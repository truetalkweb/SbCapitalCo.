export default function PrivateLayer({
  data,
  rows,
  series,
  start,
  step,
  width,
  height,
}) {
  const x = (i) => start + step * i,
    y = (p) => series.priceToCoordinate(p);
  const end = x(rows.length - 1);
  const lanes = new Map();
  return (
    <g data-private-layer="" pointerEvents="none">
      {data.boxes.map((b, i) => {
        const left = x(b.start),
          top = y(b.top),
          bottom = y(b.bot);
        if (left > width || end < 0 || bottom < 0 || top > height) return null;
        return (
          <g key={i} fill={b.color}>
            <rect
              x={left}
              y={top}
              width={Math.max(1, end - left)}
              height={Math.max(1, bottom - top)}
              fillOpacity={b.opacity}
              stroke={b.color}
              strokeOpacity=".65"
            />
            {b.mid && (
              <line
                x1={left}
                x2={end}
                y1={y((b.top + b.bot) / 2)}
                y2={y((b.top + b.bot) / 2)}
                stroke={b.color}
                strokeDasharray="4 3"
              />
            )}
            {end - Math.max(0, left) > 32 && (
              <text
                x={Math.max(left, 0) + 3}
                y={(top + bottom) / 2 + 3}
                fontSize="10"
                fill="var(--pro-text)"
                paintOrder="stroke"
                stroke="var(--pro-bg)"
                strokeWidth="2"
              >
                {b.text}
              </text>
            )}
          </g>
        );
      })}
      {data.lines.map(
        (line, i) =>
          x(line.end) >= 0 &&
          x(line.start) <= width && (
            <line
              key={i}
              x1={x(line.start)}
              x2={x(line.end)}
              y1={y(line.price)}
              y2={y(line.price)}
              stroke={line.color}
              strokeWidth="2"
              strokeDasharray={
                line.which ? undefined : line.dotted ? "2 3" : "6 4"
              }
            />
          ),
      )}
      {data.labels.map((a, i) => {
        const bar = rows[a.at],
          cx = x(a.at);
        if (!bar || cx < 0 || cx > width) return null;
        const key = a.at + "-" + a.above,
          lane = lanes.get(key) || 0;
        lanes.set(key, lane + 1);
        const cy =
          y(a.above ? bar.high : bar.low) +
          (a.above ? -1 : 1) * (13 + lane * 16);
        const w = a.text.length * 6 + 8;
        return (
          <g key={i} transform={"translate(" + cx + " " + cy + ")"}>
            <rect
              x={-w / 2}
              y="-7"
              width={w}
              height="14"
              rx="3"
              fill="var(--pro-bg)"
              opacity=".96"
            />
            <rect
              x={-w / 2}
              y="-7"
              width={w}
              height="14"
              rx="3"
              fill={a.color}
              opacity=".18"
            />
            <text
              y="3.5"
              textAnchor="middle"
              fontSize={a.kind === "entry" ? 11 : 10}
              fontWeight="700"
              fill={a.color}
              stroke="#071015"
              strokeWidth="2"
              paintOrder="stroke"
            >
              {a.text}
            </text>
          </g>
        );
      })}
    </g>
  );
}
