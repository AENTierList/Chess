import { firstHalf, type ArrowGeometry } from '../../analysis/arrows/arrows';

/** SVG overlay in board units (viewBox 0..8), so it scales with the board automatically. */
export function ArrowOverlay({ arrows }: { arrows: ArrowGeometry[] }) {
  if (!arrows.length) return null;
  return (
    <svg className="arrow-overlay" viewBox="0 0 8 8" aria-hidden="true">
      {arrows.map((a) => {
        const pts = a.points;
        const end = pts[pts.length - 1];
        const prev = pts[pts.length - 2];
        const len = Math.hypot(end.x - prev.x, end.y - prev.y) || 1;
        const ux = (end.x - prev.x) / len;
        const uy = (end.y - prev.y) / len;
        const h = a.headSize;
        // Line stops at the base of the head.
        const baseX = end.x - ux * h;
        const baseY = end.y - uy * h;
        const linePts = [...pts.slice(0, -1), { x: baseX, y: baseY }];
        const nx = -uy;
        const ny = ux;
        const head = `${end.x},${end.y} ${baseX + nx * h * 0.62},${baseY + ny * h * 0.62} ${baseX - nx * h * 0.62},${baseY - ny * h * 0.62}`;
        return (
          <g key={a.uci + a.kind} opacity={a.opacity} data-kind={a.kind} data-uci={a.uci}>
            <polyline
              points={linePts.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke={a.color}
              strokeWidth={a.width}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {a.tailColor && (
              <>
                <polyline
                  points={firstHalf(pts).map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={a.tailColor}
                  strokeWidth={a.width}
                  strokeLinejoin="round"
                />
                <circle cx={pts[0].x} cy={pts[0].y} r={a.width / 2} fill={a.tailColor} />
              </>
            )}
            <polygon points={head} fill={a.color} />
            {a.label && (
              <text x={pts[0].x} y={pts[0].y + 0.06} className="arrow-label" fill="#fff" textAnchor="middle" dominantBaseline="middle">
                {a.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
