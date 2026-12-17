"""Shared poster rules for web and local play. Edit here for scoring changes. Reuse directly."""

import json
import math
import random
from itertools import permutations
from pathlib import Path

DATA = json.loads(Path(__file__).with_name("posters.json").read_text())
COLORS = DATA["colors"]
KINDS = ["title", "circle", "triangle", "bar", "bar"]


def generate(title, level):
    palette = random.choice(DATA["palettes"])
    layout = random.choice(DATA["layouts"])
    mirror = random.choice([True, False])
    target = []
    for kind, (x, y, w, h), color in zip(KINDS, layout, [*palette, palette[2], palette[0]], strict=True):
        if mirror:
            x = 400 - x - w
        target.append(
            {
                "kind": kind,
                "text": title if kind == "title" else "",
                "x": x + random.randint(-8, 8),
                "y": y + random.randint(-8, 8),
                "w": w,
                "h": h,
                "color": color,
            }
        )
    tray = []
    for piece in target:
        kind = piece["kind"]
        w, h = {"title": (206, 70), "circle": (130, 130), "triangle": (100, 100), "bar": (170, 40)}[kind]
        if level == "easy":
            w, h = piece["w"], piece["h"]
        tray.append(dict(piece, x=0, y=0, w=w, h=h, color=piece["color"] if level == "easy" else "Ink"))
    colors = list(palette)
    if level == "hard":
        other = random.choice([t for t in DATA["titles"] if t != title])
        tray.extend([dict(tray[0], text=other), dict(tray[1], kind="diamond"), dict(tray[1], kind="star")])
        colors.extend(random.sample(sorted(set(COLORS) - set(colors)), 2))
    random.shuffle(tray)
    random.shuffle(colors)
    return target, tray, {name: COLORS[name] for name in colors}


def validate(board, tray, palette, level):
    if not isinstance(board, list) or len(board) > 5:
        raise ValueError
    seen = set()
    clean = []
    for placed in board:
        if not isinstance(placed, dict):
            raise TypeError
        index = placed.get("id")
        if type(index) is not int or index in seen or not 0 <= index < len(tray):
            raise ValueError
        seen.add(index)
        base = tray[index]
        x, y, w, h = (placed.get(key) for key in ("x", "y", "w", "h"))
        if any(type(n) is not int for n in (x, y, w, h)) or not (0 <= x and 0 <= y and 16 <= w <= 400 - x and 16 <= h <= 500 - y):
            raise ValueError
        color = placed.get("color")
        if not isinstance(color, str) or color not in palette or (base["kind"] == "circle" and w != h):
            raise ValueError
        if level == "easy" and (w, h, color) != (base["w"], base["h"], base["color"]):
            raise ValueError
        clean.append(dict(base, id=index, x=x, y=y, w=w, h=h, color=color))
    return clean


WEIGHTS = {
    "easy": {"Position": 20},
    "medium": {"Position": 10, "Size": 6, "Colour": 4},
    "hard": {"Position": 8, "Size": 5, "Colour": 4, "Shape": 3},
}


def accuracy(a, b):
    dx = a["x"] - b["x"] + (a["w"] - b["w"]) / 2
    dy = a["y"] - b["y"] + (a["h"] - b["h"]) / 2
    distance = math.hypot(dx, dy)
    return {
        "Position": 1 if distance <= 5 else math.exp(-((distance / 100) ** 2)),
        "Size": sum(min(a[k], b[k]) / max(a[k], b[k]) for k in ("w", "h")) / 2,
        "Colour": int(a["color"] == b["color"]),
        "Shape": int((a["kind"], a["text"]) == (b["kind"], b["text"])),
    }


def evaluate(target, board, level):
    weights = WEIGHTS[level]
    # Five slots give at most 120 assignments. Cache the pair scores before searching.
    pairs = [[accuracy(piece, slot) for slot in target] for piece in board]
    values = [[sum(w * pair[k] for k, w in weights.items()) for pair in row] for row in pairs]

    def total(order):
        return math.fsum(values[i][j] for i, j in enumerate(order))

    best = max(permutations(range(len(target)), len(board)), key=total)
    score = round(total(best), 1)
    metrics = {k: round(20 * math.fsum(pairs[i][j][k] for i, j in enumerate(best)), 1) for k in weights}
    rank = "SABCD"[sum(score < threshold for threshold in (90, 80, 70, 60))]
    return {"score": score, "metrics": metrics, "rank": rank}


def outcome(scores, times, final):
    # Times are integer milliseconds. Compare the same rounds as the displayed score.
    values = [round(sum(row), 1) if final else row[-1] for row in scores]
    elapsed = [sum(row) if final else row[-1] for row in times]
    winner = None
    timed = False
    if len(values) == 2:
        if values[0] != values[1]:
            winner = values.index(max(values))
        elif values[0] > 0 and elapsed[0] != elapsed[1]:
            timed = True
            winner = elapsed.index(min(elapsed))
    return {"winner": winner, "timed": timed, "elapsed": elapsed}
