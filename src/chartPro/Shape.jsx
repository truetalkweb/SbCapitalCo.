import { color, nearest, plan, isPlan } from "./model";
import { volumeWeighted } from "./studies";

function regression(rows, i, j) {
  const data = rows.slice(Math.min(i, j), Math.max(i, j) + 1);
  const mean = data.reduce((sum, b) => sum + b.close, 0) / data.length;
  const center = (data.length - 1) / 2;
  const slope =
    data.reduce((s, b, k) => s + (k - center) * (b.close - mean), 0) /
    (data.reduce((s, b, k) => s + (k - center) ** 2, 0) || 1);
  const start = mean - slope * center;
  const deviation = Math.sqrt(
    data.reduce((s, b, k) => s + (b.close - start - k * slope) ** 2, 0) /
      data.length,
  );
  return [start, start + 2 * center * slope, deviation];
}
const money = (n) => Number(n).toFixed(2);
export default function Shape({
  d,
  project,
  rows,
  width,
  height,
  selected,
  begin,
  risk,
  cap,
  nativeAnchor,
  preview = false,
}) {
  const coords = d.points.map(project);
  const [a, b = a, c = b] = coords;
  if (
    !a ||
    coords.some((v) => !v || !Number.isFinite(v.x) || !Number.isFinite(v.y))
  )
    return null;
  const { x, y } = a,
    dx = b.x - x,
    dy = b.y - y;
  const tint = color(d.color),
    thick = +d.width || 2;
  const [first, second = first, third = second] = d.points;
  const left = Math.min(x, b.x),
    top = Math.min(y, b.y),
    w = Math.max(1, Math.abs(dx)),
    h = Math.max(1, Math.abs(dy));
  const line = (x1, y1, x2, y2, stroke = tint, dash) => (
    <line {...{ x1, y1, x2, y2, stroke }} strokeDasharray={dash} />
  );
  const text = (tx, ty, label, fill = tint) => (
    <text
      x={Math.max(3, Math.min(width - 60, tx))}
      y={Math.max(12, Math.min(height - 3, ty))}
      fill={fill}
      stroke="var(--pro-bg)"
      strokeWidth={3}
      paintOrder="stroke"
      fontSize={11}
      fontWeight="600"
    >
      {label}
    </text>
  );
  const box = (px, py, rw, rh, fill = tint) => (
    <rect
      x={px}
      y={py}
      width={rw}
      height={rh}
      stroke={fill}
      fill={fill}
      fillOpacity=".14"
    />
  );
  let body;
  switch (d.type) {
    case "Horizontal":
      body = (
        <>
          {line(0, y, width, y)}
          {text(width - 72, y - 5, money(first.p))}
        </>
      );
      break;
    case "Vertical":
      body = line(x, 0, x, height);
      break;
    case "Ray": {
      const k = dx
        ? (dx > 0 ? width - x : -x) / dx
        : dy
          ? (dy > 0 ? height - y : -y) / dy
          : 1;
      body = line(x, y, x + dx * k, y + dy * k);
      break;
    }
    case "Parallel channel":
      body = (
        <>
          <polygon
            points={[
              [x, y],
              [b.x, b.y],
              [c.x + dx, c.y + dy],
              [c.x, c.y],
            ].join(" ")}
            fill={tint}
            fillOpacity=".09"
            stroke="none"
          />
          {line(x, y, b.x, b.y)}
          {line(c.x, c.y, c.x + dx, c.y + dy)}
        </>
      );
      break;
    case "Regression channel": {
      const [start, end, sd] = regression(
        rows,
        nearest(rows, first.t),
        nearest(rows, second.t),
      );
      body = [-2, 0, 2].map((k) => (
        <g key={k}>
          {line(
            left,
            project({ t: first.t, p: start + k * sd }).y,
            left + w,
            project({ t: first.t, p: end + k * sd }).y,
            tint,
            k ? "5 3" : "",
          )}
        </g>
      ));
      break;
    }
    case "Retracement":
    case "Extension": {
      const ext = d.type === "Extension";
      body = (
        <>
          {line(x, y, b.x, b.y, tint, "3 3")}
          {ext && line(b.x, b.y, c.x, c.y, tint, "3 3")}
          {(ext
            ? [0, 0.618, 1, 1.272, 1.618, 2.618]
            : [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]
          ).map((f) => {
            const p =
              (ext ? third.p : second.p) +
              (ext ? second.p - first.p : first.p - second.p) * f;
            if (p <= 0) return null;
            const py = project({ t: first.t, p }).y;
            return (
              <g key={f}>
                {line(
                  left,
                  py,
                  Math.max(left + w, c.x) + 44,
                  py,
                  tint,
                  f === 0.5 ? "5 3" : "",
                )}
                {text(left + 3, py - 3, f + " · " + money(p))}
              </g>
            );
          })}
        </>
      );
      break;
    }
    case "Supply":
    case "Demand":
    case "Rectangle":
      body = (
        <>
          {box(
            left,
            top,
            d.type === "Rectangle" ? w : Math.max(1, width - left),
            h,
          )}
          {d.type !== "Rectangle" && text(left + 6, top + 14, d.type)}
        </>
      );
      break;
    case "Triangle":
      body = (
        <polygon
          points={[
            [x, y],
            [b.x, b.y],
            [c.x, c.y],
          ].join(" ")}
          fill={tint}
          fillOpacity=".15"
        />
      );
      break;
    case "Circle":
      body = (
        <circle
          cx={x}
          cy={y}
          r={Math.hypot(dx, dy)}
          fill={tint}
          fillOpacity=".1"
        />
      );
      break;
    case "Arrow":
      body = (
        <>
          {line(x, y, b.x, b.y)}
          <path
            transform={
              "translate(" +
              b.x +
              " " +
              b.y +
              ") rotate(" +
              (Math.atan2(dy, dx) * 180) / Math.PI +
              ")"
            }
            d="M0 0 L-10 -5 L-10 5 Z"
            fill={tint}
          />
        </>
      );
      break;
    case "Price label":
      body = (
        <>
          {line(x, y, x + 36, y)}
          {text(x + 5, y - 5, first.p.toFixed(4))}
        </>
      );
      break;
    case "Text":
    case "Note":
      body = (
        <>
          <circle cx={x} cy={y} r={3} fill={tint} />
          {text(x + 7, y, d.text || d.type)}
        </>
      );
      break;
    case "Anchored VWAP": {
      const values =
        first.t < rows[0].time ? [] : volumeWeighted(rows, first.t);
      const points = values.flatMap((v, i) => {
        if (!v) return [];
        const p = project({ t: rows[i].time, p: v.mean });
        return [[p.x, p.y]];
      });
      body = (
        <>
          {nativeAnchor !== d.id && <polyline points={points.join(" ")} />}
          {text(x, y, values.at(-1) ? "AVWAP" : "AVWAP · incomplete")}
        </>
      );
      break;
    }
    case "Long":
    case "Short": {
      const setup = plan(d, risk, cap);
      const edge = Math.max(x + 65, b.x, c.x);
      body = (
        <>
          {box(x, Math.min(y, c.y), edge - x, Math.abs(y - c.y), "#14c591")}
          {box(x, Math.min(y, b.y), edge - x, Math.abs(dy), "#f45767")}
          {text(
            x + 4,
            y - 4,
            setup
              ? setup.quantity + " sh · " + setup.ratio.toFixed(2) + "R"
              : "Check levels",
          )}
          {text(x + 4, c.y - 4, "Target " + money(third.p), "#14c591")}
          {text(x + 4, b.y + 13, "Stop " + money(second.p), "#f45767")}
        </>
      );
      break;
    }
    case "Ruler":
    case "Time range":
    case "Price range": {
      const delta = second.p - first.p,
        minutes = Math.round(Math.abs(second.t - first.t) / 60);
      const value =
        delta.toFixed(3) + " (" + ((100 * delta) / first.p).toFixed(2) + "%)";
      const duration =
        minutes +
        " min · " +
        Math.abs(nearest(rows, second.t) - nearest(rows, first.t)) +
        " bars";
      body = (
        <>
          {box(left, top, w, h)}
          {line(x, y, b.x, b.y, tint, "4 4")}
          {text(
            left + 3,
            top - 5,
            d.type === "Ruler"
              ? value + " · " + duration
              : d.type === "Price range"
                ? value
                : duration,
          )}
        </>
      );
      break;
    }
    default:
      body = line(x, y, b.x, b.y);
  }
  return (
    <g
      className="cp-shape"
      data-id={d.id}
      data-tool={d.type}
      stroke={tint}
      strokeWidth={thick}
      fill="none"
      style={{
        pointerEvents: preview ? "none" : "visiblePainted",
        cursor: d.locked ? "pointer" : "move",
        touchAction: "none",
      }}
      onPointerDown={(e) => begin(e, d, -1)}
    >
      {body}
      {!["Note", "Text"].includes(d.type) &&
        d.text &&
        text(x + 6, y - 7, d.text)}
      {selected &&
        !d.locked &&
        coords.map((p, i) => (
          <circle
            key={i}
            data-handle={i}
            cx={p.x}
            cy={p.y}
            r={5}
            stroke={tint}
            strokeWidth={2}
            fill="var(--pro-bg)"
            style={{ cursor: isPlan(d.type) && i ? "ns-resize" : "grab" }}
            onPointerDown={(e) => begin(e, d, i)}
          />
        ))}
    </g>
  );
}
