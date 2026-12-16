// Edit the timed poster workspace here. Reuse Shape when adding new tools.
import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { LockKeyhole, Trash2, Undo2, Check } from "lucide-react";
import { Shape, Poster } from "./Artwork";
import type { Placed, State } from "./types";

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value)));
type Drag = { start: Placed; initial: Placed[]; clientX: number; clientY: number; corner: string; pointer: number; fromTray: boolean };

function transform(d: Drag, dx: number, dy: number): Placed {
  const p = d.start;
  if (!d.corner) return { ...p, x: clamp(p.x + dx, 0, 400 - p.w), y: clamp(p.y + dy, 0, 500 - p.h) };
  const left = d.corner.includes("w"),
    top = d.corner.includes("n");
  const maxW = left ? p.x + p.w : 400 - p.x,
    maxH = top ? p.y + p.h : 500 - p.y;
  const addW = left ? -dx : dx,
    addH = top ? -dy : dy;
  let w = clamp(p.w + addW, 16, maxW),
    h = clamp(p.h + addH, 16, maxH);
  if (p.kind === "circle") {
    w = clamp(p.w + (Math.abs(addW) > Math.abs(addH) ? addW : addH), 16, Math.min(maxW, maxH));
    h = w;
  }
  return { ...p, x: left ? p.x + p.w - w : p.x, y: top ? p.y + p.h - h : p.y, w, h };
}

export function Editor({ state, submit }: { state: State; submit: (board: Placed[], lock: boolean) => void }) {
  const { tray, palette, level, locked, me } = state;
  const [board, setBoard] = useState<Placed[]>([]);
  const [id, select] = useState(-1);
  const [history, setHistory] = useState<Placed[][]>([]);
  const canvas = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const selected = board.find((p) => p.id === id);
  const easy = level === "easy";
  function update(next: Placed[]) {
    setBoard(next);
    submit(next, false);
  }
  function commit(next: Placed[], previous = board) {
    setHistory((h) => [...h.slice(-49), previous]);
    update(next);
  }
  function undo() {
    if (!history.length) return;
    update(history[history.length - 1]);
    setHistory(history.slice(0, -1));
    select(-1);
  }
  function remove() {
    if (selected) {
      commit(board.filter((p) => p.id !== id));
      select(-1);
    }
  }
  function start(e: PointerEvent, p: Placed, corner = "", fromTray = false) {
    if (e.button !== 0 || drag.current) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    select(p.id);
    drag.current = { initial: board, start: p, clientX: e.clientX, clientY: e.clientY, corner, pointer: e.pointerId, fromTray };
  }
  function add(index: number): Placed {
    const p = tray[index];
    return { ...p, id: index, x: Math.round((400 - p.w) / 2), y: Math.round((500 - p.h) / 2) };
  }
  function move(e: PointerEvent, finish = false) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId || !canvas.current) return;
    const rect = canvas.current.getBoundingClientRect();
    const scale = 400 / rect.width;
    const dx = e.clientX - d.clientX,
      dy = e.clientY - d.clientY;
    let next: Placed[];
    if (d.fromTray) {
      const p = { ...d.start };
      if (Math.hypot(dx, dy) > 5) {
        p.x = clamp((e.clientX - rect.left) * scale - p.w / 2, 0, 400 - p.w);
        p.y = clamp((e.clientY - rect.top) * scale - p.h / 2, 0, 500 - p.h);
      }
      next = [...d.initial, p];
    } else {
      const changed = transform(d, dx * scale, dy * scale);
      next = d.initial.map((p) => (p.id === changed.id ? changed : p));
    }
    if (finish) {
      drag.current = null;
      if (JSON.stringify(next) !== JSON.stringify(d.initial)) commit(next, d.initial);
      else update(next);
    } else update(next);
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (locked[me] || drag.current) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      }
      if (e.key === "Delete" || e.key === "Backspace") remove();
      if (!selected || !e.key.startsWith("Arrow")) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const x = clamp(selected.x + step * (Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft")), 0, 400 - selected.w);
      const y = clamp(selected.y + step * (Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp")), 0, 500 - selected.h);
      commit(board.map((p) => (p.id === id ? { ...p, x, y } : p)));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (locked[me])
    return (
      <div className="center">
        <h2>Locked in</h2>
        <p>Waiting for your opponent…</p>
        <Poster pieces={board} palette={palette} />
      </div>
    );
  return (
    <div
      className="editor"
      onPointerMove={(e) => move(e)}
      onPointerUp={(e) => move(e, true)}
      onPointerCancel={() => {
        if (drag.current) update(drag.current.initial);
        drag.current = null;
      }}
    >
      <svg ref={canvas} className="poster editable" viewBox="0 0 400 500" aria-label="Your canvas" onPointerDown={() => select(-1)}>
        {board.map((p) => (
          <g key={p.id} onPointerDown={(e) => start(e, p)} style={{ cursor: "move" }}>
            <rect {...{ x: p.x, y: p.y, width: p.w, height: p.h }} fill="transparent" />
            <Shape piece={p} palette={palette} />
          </g>
        ))}
        {selected && (
          <g>
            <rect x={selected.x} y={selected.y} width={selected.w} height={selected.h} stroke="#5742ff" strokeWidth="2" fill="none" pointerEvents="none" />
            {!easy &&
              ["nw", "ne", "se", "sw"].map((c) => (
                <rect
                  key={c}
                  aria-label={"Resize " + c}
                  width="16"
                  height="16"
                  rx="3"
                  x={selected.x + (c.includes("w") ? 0 : selected.w) - 8}
                  y={selected.y + (c.includes("n") ? 0 : selected.h) - 8}
                  fill="white"
                  stroke="#5742ff"
                  strokeWidth="3"
                  style={{ cursor: c + "-resize" }}
                  onPointerDown={(e) => start(e, selected, c)}
                />
              ))}
          </g>
        )}
      </svg>
      <section className="panel tools">
        <div className="row">
          <strong>Pieces</strong>
          <span>{board.length} / 5</span>
        </div>
        <p>{easy ? "Drag each piece into place." : level === "hard" ? "Pick five. Watch for decoys." : "Drag to move. Pull corners to resize."}</p>
        <div className="pieces">
          {tray.map((p, i) => {
            const used = board.some((item) => item.id === i);
            return (
              <button
                key={i}
                aria-label={p.text || p.kind}
                className={id === i ? "picked" : ""}
                disabled={!used && board.length === 5}
                onPointerDown={(e) => {
                  if (used) select(i);
                  else start(e, add(i), "", true);
                }}
                onClick={(e) => {
                  if (e.detail === 0 && !used) {
                    commit([...board, add(i)]);
                    select(i);
                  }
                }}
              >
                <svg viewBox={`0 0 ${p.w} ${p.h}`}>
                  <Shape piece={p} palette={palette} />
                </svg>
                {used && <Check size={14} />}
              </button>
            );
          })}
        </div>
        {!easy && (
          <>
            <strong>Colour</strong>
            <div className="colors">
              {Object.entries(palette).map(([name, value]) => (
                <button
                  key={name}
                  title={name}
                  aria-label={name}
                  style={{ background: value }}
                  disabled={!selected}
                  aria-pressed={selected?.color === name}
                  onClick={() => commit(board.map((p) => (p.id === id ? { ...p, color: name } : p)))}
                >
                  {selected?.color === name && <Check size={18} />}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="row actions">
          <button disabled={!history.length} onClick={undo}>
            <Undo2 />
            Undo
          </button>
          <button disabled={!selected} onClick={remove}>
            <Trash2 />
            Remove
          </button>
        </div>
        <button className="primary full" onClick={() => submit(board, true)}>
          <LockKeyhole /> Lock in
        </button>
      </section>
    </div>
  );
}
