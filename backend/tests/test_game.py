"""Game and socket regression tests. Extend with new rules. Copy room tests for new phases."""

import pytest

from backend.game import accuracy, evaluate, generate, outcome, validate
from backend.game.server import DURATIONS, game_app


@pytest.mark.parametrize("level", ["easy", "medium", "hard"])
def test_rules(level):
    target, tray, palette = generate("NIGHT SHIFT", level)
    assert len(tray) == (8 if level == "hard" else 5)
    assert len(palette) == (5 if level == "hard" else 3)
    assert evaluate(target, list(reversed(target)), level)["score"] == 100
    assert evaluate(target, [], level)["score"] == 0
    assert evaluate(target, [target[0], target[1]], level)["score"] == 40
    a = dict(target[0], x=0, w=300)
    assert accuracy(a, dict(a, x=100))["Position"] == pytest.approx(0.36787944)
    assert accuracy(a, dict(a, x=5))["Position"] == 1
    assert accuracy(a, dict(a, text="fake"))["Shape"] == 0
    wrong = [dict(p, color="other") for p in target]
    assert evaluate(target, wrong, level)["score"] == (100 if level == "easy" else 80)
    sample = dict(tray[0], id=0, kind="fake")
    assert validate([sample], tray, palette, level)[0]["kind"] == tray[0]["kind"]
    for bad in [
        [sample, sample],
        [dict(sample, x=-1)],
        [dict(sample, w=401)],
        [dict(sample, id=False)],
        [dict(sample, color=None)],
        [dict(sample, y=float("nan"))],
    ]:
        with pytest.raises(ValueError):
            validate(bad, tray, palette, level)
    if level == "easy":
        with pytest.raises(ValueError):
            validate([dict(sample, h=19)], tray, palette, level)


async def phase(ws, name):
    while True:
        state = await ws.receive_json(timeout=3)
        if state["phase"] == name:
            return state


async def test_two_rounds(aiohttp_client, monkeypatch):
    for name in DURATIONS:
        monkeypatch.setitem(DURATIONS, name, 0.04 if name != "build" else 0.4)
    client = await aiohttp_client(game_app())
    host = await client.ws_connect("/ws/game")
    guest = await client.ws_connect("/ws/game")
    third = await client.ws_connect("/ws/game")
    await host.send_json({"action": "host", "level": "medium", "rounds": 2})
    code = (await phase(host, "lobby"))["code"]
    await guest.send_json({"action": "join", "code": code})
    assert (await phase(guest, "lobby"))["me"] == 1
    await third.send_json({"action": "join", "code": code})
    assert "error" in await third.receive_json()
    titles = set()
    for number in [1, 2, 1]:
        for ws in [host, guest]:
            await ws.send_json({"action": "ready"})
        preview = await phase(host, "preview")
        assert preview["number"] == number
        assert preview["target"] == (await phase(guest, "preview"))["target"]
        titles.add(preview["target"][0]["text"])
        if number == 2:
            assert len(titles) == 2
        build = await phase(host, "build")
        assert not build["target"] and not build["boards"]
        piece = preview["target"][0]
        index = next(i for i, p in enumerate(build["tray"]) if p["kind"] == "title")
        await host.send_json({"action": "lock", "board": [dict(piece, id=index)], "round": number})
        await host.send_json({"action": "lock", "board": [], "round": number})
        locked = await phase(host, "build")
        assert locked["locked"] == [True, False] and not locked["boards"]
        if number == 1:
            await guest.send_json({"action": "lock", "board": [], "round": number})
        result = await phase(host, "result")
        assert result["results"]["winner"] == 0
        assert result["results"]["reports"][0]["metrics"]["Size"] == 20
        assert result["scores"] == [[20] * number, [0] * number]
        assert result["scores"] == (await phase(guest, "result"))["scores"]
    for ws in [host, guest, third]:
        await ws.close()


async def test_disconnect(aiohttp_client):
    client = await aiohttp_client(game_app())
    first = await client.ws_connect("/ws/game")
    second = await client.ws_connect("/ws/game")
    await first.send_json({"action": "host", "level": "easy", "rounds": 11})
    assert "error" in await first.receive_json()
    await first.send_json({"action": "host", "level": "easy", "rounds": 10})
    await second.send_json({"action": "join", "code": (await phase(first, "lobby"))["code"]})
    await phase(second, "lobby")
    await second.close()
    assert not (await phase(first, "cancelled"))["boards"]
    await first.close()


def test_time_and_ranks():
    scores = [[40, 50], [40, 50]]
    times = [[5000, 1000], [1000, 2000]]
    assert outcome(scores, times, True) == {"winner": 1, "timed": True, "elapsed": [6000, 3000]}
    assert outcome(scores, times, False)["winner"] == 0
    assert outcome([[0], [0]], times, False)["winner"] is None
    target, _, _ = generate("ECHO", "hard")
    wrong = [dict(p, kind="star") for p in target]
    report = evaluate(target, wrong, "hard")
    assert report["score"] == 85 and report["rank"] == "A"
    assert report["metrics"]["Shape"] == 0
    assert evaluate(target, target, "hard")["rank"] == "S"
    assert evaluate(target, [], "hard")["rank"] == "D"
