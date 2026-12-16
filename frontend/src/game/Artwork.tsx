// Shared SVG artwork for trays, previews and results. Extend the shape list here.
import type { Piece } from "./types";

export function Shape({ piece, palette }: { piece: Piece; palette: Record<string, string> }) {
  const { x, y, w, h, kind, text, color } = piece;
  const fill = palette[color];
  if (kind === "title")
    return (
      <svg x={x} y={y} width={w} height={h} viewBox="0 0 250 100" preserveAspectRatio="none">
        <text x="0" y="98" fontFamily="Archivo Black,sans-serif" fontSize="140" textLength="250" lengthAdjust="spacingAndGlyphs" fill={fill}>
          {text}
        </text>
      </svg>
    );
  if (kind === "circle") return <circle cx={x + w / 2} cy={y + h / 2} r={w / 2} fill={fill} />;
  if (kind === "bar") return <rect x={x} y={y} width={w} height={h} fill={fill} />;
  const paths: Record<string, string> = {
    triangle: "M50 0L100 100H0Z",
    diamond: "M50 0L100 50L50 100L0 50Z",
    star: "M50 0L62 36H100L70 60L81 100L50 76L19 100L30 60L0 36H38Z",
  };
  return <path transform={`translate(${x} ${y}) scale(${w / 100} ${h / 100})`} d={paths[kind]} fill={fill} />;
}

export function Poster({
  pieces,
  palette,
  overlay = [],
  opacity = 50,
}: {
  pieces: Piece[];
  palette: Record<string, string>;
  overlay?: Piece[];
  opacity?: number;
}) {
  return (
    <svg viewBox="0 0 400 500" className="poster" aria-label="Poster">
      {pieces.map((p, i) => (
        <Shape key={i} piece={p} palette={palette} />
      ))}
      {overlay.length > 0 && (
        <g opacity={opacity / 100}>
          <rect width="400" height="500" fill="#fff9ee" />
          {overlay.map((p, i) => (
            <Shape key={i} piece={p} palette={palette} />
          ))}
        </g>
      )}
    </svg>
  );
}
