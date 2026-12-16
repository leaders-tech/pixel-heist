"""Shared poster rules for web and local play. Edit here for scoring changes. Reuse directly."""

import json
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


def points(a, b):
    if (a["kind"], a["text"]) != (b["kind"], b["text"]):
        return 0
    overlap = 1
    for axis, extent in [("x", "w"), ("y", "h")]:
        end = min(a[axis] + a[extent], b[axis] + b[extent])
        overlap *= max(0, end - max(a[axis], b[axis]))
    union = a["w"] * a["h"] + b["w"] * b["h"] - overlap
    return (20 if a["color"] == b["color"] else 15) * overlap / union


def score(target, board):
    # Assign each bar to a different target, even when both sit on the same spot.
    result = 0
    for kind in set(KINDS):
        actual = [p for p in board if p["kind"] == kind]
        matching = [p for p in target if p["kind"] == kind]
        result += max(sum(points(a, b) for a, b in zip(actual, order)) for order in permutations(matching))
    return round(result, 1)
