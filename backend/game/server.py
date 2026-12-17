"""Run guest rooms. Edit for match transitions and socket messages. Reuse poster rules separately."""

import asyncio
import json
import random
import secrets
from contextlib import suppress
from dataclasses import dataclass, field

from aiohttp import WSMsgType, web

from . import DATA, evaluate, generate, outcome, validate

DURATIONS = {"countdown": 3, "preview": 5, "build": 30}


@dataclass
class Player:
    ws: web.WebSocketResponse
    ready: bool = False
    locked: bool = False
    board: list = field(default_factory=list)
    times: list = field(default_factory=list)
    scores: list = field(default_factory=list)


class Match:
    def __init__(self, code, level, rounds, host):
        self.code = code
        self.level = level
        self.rounds = rounds
        self.results = {}
        self.players = [host]
        self.phase = "lobby"
        self.timer = None
        self.deadline = 0
        self.number = 0
        self.titles = []
        self.target = []
        self.tray = []
        self.palette = {}
        self.lock = asyncio.Lock()

    def change(self, phase):
        if self.timer:
            self.timer.cancel()
            self.timer = None
        self.phase = phase
        self.deadline = 0
        if phase in DURATIONS:
            loop = asyncio.get_running_loop()
            self.deadline = loop.time() + DURATIONS[phase]
            self.timer = loop.call_at(self.deadline, lambda: asyncio.create_task(self.advance(phase)))
        if phase == "result":
            for player in self.players:
                if not player.locked:
                    player.times.append(round(1000 * DURATIONS["build"]))
            reports = [evaluate(self.target, p.board, self.level) for p in self.players]
            for p, report in zip(self.players, reports, strict=True):
                p.scores.append(report["score"])
            self.results = {"reports": reports, **outcome([p.scores for p in self.players], [p.times for p in self.players], self.number == self.rounds)}

    async def advance(self, phase):
        async with self.lock:
            if self.phase != phase:
                return
            self.change({"countdown": "preview", "preview": "build", "build": "result"}[phase])
            await self.publish()

    def start_round(self):
        if self.number in (0, self.rounds):
            self.number = 0
            self.titles = random.sample(DATA["titles"], self.rounds)
            for player in self.players:
                player.scores.clear()
                player.times.clear()
        self.target, self.tray, self.palette = generate(self.titles[self.number], self.level)
        self.number += 1
        for player in self.players:
            player.ready = player.locked = False
            player.board = []
        self.change("countdown")

    def snapshot(self):
        return {
            "code": self.code,
            "level": self.level,
            "rounds": self.rounds,
            "number": self.number,
            "phase": self.phase,
            "remaining": max(0, self.deadline - asyncio.get_running_loop().time()),
            "ready": [p.ready for p in self.players],
            "locked": [p.locked for p in self.players],
            "results": self.results if self.phase == "result" else {},
            "scores": [p.scores for p in self.players],
            "online": [not p.ws.closed for p in self.players],
            "target": self.target if self.phase in ("preview", "result") else [],
            "tray": self.tray if self.phase == "build" else [],
            "palette": self.palette,
            "boards": [p.board for p in self.players] if self.phase == "result" else [],
        }

    async def publish(self):
        snapshot = self.snapshot()
        for i, p in enumerate(self.players):
            if not p.ws.closed:
                with suppress(ConnectionError):
                    await p.ws.send_json(dict(snapshot, me=i))

    async def handle(self, player, data):
        async with self.lock:
            action = data.get("action")
            if action == "ready" and self.phase in ("lobby", "result"):
                if any(p.ws.closed for p in self.players):
                    return
                player.ready = True
                if len(self.players) == (2 if self.code else 1) and all(p.ready for p in self.players):
                    self.start_round()
                await self.publish()
            elif action in ("edit", "lock") and self.phase == "build" and not player.locked:
                if data.get("round") != self.number or asyncio.get_running_loop().time() >= self.deadline:
                    return
                player.board = validate(data.get("board"), self.tray, self.palette, self.level)
                if action == "lock":
                    elapsed = DURATIONS["build"] - (self.deadline - asyncio.get_running_loop().time())
                    player.times.append(round(1000 * min(DURATIONS["build"], elapsed)))
                    player.locked = True
                    if all(p.locked for p in self.players):
                        self.change("result")
                    await self.publish()

    async def leave(self, player):
        async with self.lock:
            if all(p.ws.closed for p in self.players):
                self.change("closed")
            elif self.phase != "result" and not (self.phase == "build" and player.locked):
                self.change("cancelled")
            await self.publish()


def setup_game(app):
    rooms = {}

    async def play(request):
        ws = web.WebSocketResponse(heartbeat=15, max_msg_size=8192, receive_timeout=900)
        await ws.prepare(request)
        player = Player(ws)
        match = None
        try:
            async for msg in ws:
                if msg.type != WSMsgType.TEXT:
                    break
                try:
                    data = json.loads(msg.data)
                    if not isinstance(data, dict):
                        raise TypeError
                    if match:
                        await match.handle(player, data)
                        continue
                    action = data.get("action")
                    if action == "join":
                        code = str(data.get("code", "")).upper()
                        room = rooms.get(code)
                        if not room or room.phase != "lobby" or len(room.players) != 1:
                            await ws.send_json({"error": "Room not found or already full. Check the code."})
                            continue
                        match = room
                        match.players.append(player)
                    elif action in ("host", "solo"):
                        level = data.get("level")
                        count = data.get("rounds") if action == "host" else 1
                        if level not in ("easy", "medium", "hard") or type(count) is not int or not 1 <= count <= 10:
                            raise ValueError
                        code = ""
                        if action == "host":
                            while not code or code in rooms:
                                code = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(5))
                        match = Match(code, level, count, player)
                        if code:
                            rooms[code] = match
                        else:
                            match.start_round()
                    else:
                        raise ValueError
                    await match.publish()
                except ValueError, TypeError, RecursionError:
                    await ws.send_json({"error": "Invalid game data. Please try again."})
        finally:
            if match:
                rooms.pop(match.code, None)
                await ws.close()
                await match.leave(player)
        return ws

    app.router.add_get("/ws/game", play)


async def health(request):
    return web.json_response({"ok": True, "data": {"status": "ok"}})


def game_app():
    app = web.Application()
    app.router.add_get("/api/health", health)
    setup_game(app)
    return app
