// Match protocol. Edit alongside backend/game/server.py. Reuse for new views.
export type Level = "easy" | "medium" | "hard";
export type Piece = { kind: string; text: string; color: string; x: number; y: number; w: number; h: number };
export type Placed = Piece & { id: number };
export type State = {
  phase: "lobby" | "countdown" | "preview" | "build" | "result" | "cancelled";
  me: number;
  number: number;
  rounds: number;
  level: Level;
  code: string;
  remaining: number;
  palette: Record<string, string>;
  target: Piece[];
  tray: Piece[];
  boards: Placed[][];
  ready: boolean[];
  locked: boolean[];
  results: { reports: { rank: string; metrics: Record<string, number> }[]; winner: number | null; timed: boolean; elapsed: number[] };
  scores: number[][];
  online: boolean[];
};
