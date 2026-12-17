import { createContext } from "react";
import { compute, volumeWeighted, periods, session } from "./studies.js";

export const StudioContext = createContext(null);
export const groups = {
  Lines: [
    "Trend line",
    "Horizontal",
    "Vertical",
    "Ray",
    "Parallel channel",
    "Regression channel",
  ],
  Fibonacci: ["Retracement", "Extension"],
  Shapes: ["Rectangle", "Circle", "Triangle", "Supply", "Demand"],
  Annotations: ["Text", "Arrow", "Price label", "Note", "Anchored VWAP"],
  Measure: ["Price range", "Time range", "Ruler", "Long", "Short"],
};
export const tools = Object.values(groups).flat();
export const countFor = (t) =>
  [
    "Horizontal",
    "Vertical",
    "Text",
    "Note",
    "Price label",
    "Anchored VWAP",
  ].includes(t)
    ? 1
    : ["Parallel channel", "Triangle", "Extension", "Long", "Short"].includes(t)
      ? 3
      : 2;
export const isPlan = (t) => ["Long", "Short"].includes(t);
export const defaults = {
  up: "#00c896",
  down: "#ef5350",
  mode: "Candles",
  scale: "Linear",
  countdown: true,
  crosshair: true,
  shade: false,
  levels: false,
  events: false,
  link: false,
  favorites: [],
  studies: {},
  templates: [],
};
export const palette = [
  "#38bdf8",
  "#2dd4bf",
  "#f59e0b",
  "#fb7185",
  "#b599ff",
  "#94a3b8",
];
export const color = (v) =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : palette[0];
export const uid = () => crypto.randomUUID();
export function validShape(d) {
  return (
    tools.includes(d?.type) &&
    typeof d.id === "string" &&
    Array.isArray(d.points) &&
    d.points.length === countFor(d.type) &&
    d.points.every(
      (p) => Number.isFinite(p?.t) && Number.isFinite(p?.p) && p.p > 0,
    )
  );
}
export function plan(shape, risk, cap) {
  if (!isPlan(shape?.type) || !validShape(shape)) return null;
  const [entry, stop, target] = shape.points.map((p) => +p.p.toFixed(4));
  const direction = shape.type === "Long" ? 1 : -1;
  const loss = direction * (entry - stop),
    gain = direction * (target - entry);
  if (!(loss > 0 && gain > 0 && entry > 0 && stop > 0 && target > 0))
    return null;
  const quantity = Math.max(
    0,
    Math.floor(Math.min(+risk / loss, +cap / entry) + 1e-9),
  );
  if (!Number.isSafeInteger(quantity)) return null;
  return {
    entry,
    stop,
    target,
    quantity,
    notional: entry * quantity,
    risk: loss * quantity,
    reward: gain * quantity,
    percent: (loss / entry) * 100,
    upside: (gain / entry) * 100,
    ratio: gain / loss,
    side: direction > 0 ? "BUY" : "SELL_SHORT",
  };
}
export function dayLevels(rows, tf) {
  const days = new Map();
  for (const b of rows) {
    const { key, m, close } = session(b.time);
    if (!days.has(key)) days.set(key, {});
    const d = days.get(key);
    const prefix =
      tf === "1D" || (m >= 570 && m < close)
        ? "day"
        : m >= 240 && m < 570
          ? "pre"
          : "";
    if (!prefix) continue;
    d[prefix + "High"] = Math.max(d[prefix + "High"] ?? -Infinity, b.high);
    d[prefix + "Low"] = Math.min(d[prefix + "Low"] ?? Infinity, b.low);
  }
  const list = [...days.values()],
    prior = list
      .slice(0, -1)
      .reverse()
      .find((d) => d.dayHigh);
  return {
    PDH: prior?.dayHigh,
    PDL: prior?.dayLow,
    PMH: list.at(-1)?.preHigh,
    PML: list.at(-1)?.preLow,
  };
}
export const conditions = [
  "VWAP cross",
  "EMA 9/20 cross",
  "RSI above",
  "RSI below",
  "Volume spike",
  "Opening range break",
];
export const canAlert = (t) =>
  ["Horizontal", "Ray", "Trend line", "Supply", "Demand", "Rectangle"].includes(
    t,
  );
export function signal(rule, rows, drawings, tf) {
  const b = rows.at(-1);
  if (!b) return null;
  const value = (id, n) => compute(id, rows, { n }, tf)[0]?.at(-1);
  if (rule.drawing) {
    const d = drawings.find((x) => x.id === rule.drawing);
    if (!d) return null;
    const [a, z] = d.points;
    if (["Supply", "Demand", "Rectangle"].includes(d.type))
      return +(b.close >= Math.min(a.p, z.p) && b.close <= Math.max(a.p, z.p));
    if (d.type === "Horizontal") return b.close - a.p;
    if (!z || z.t === a.t) return null;
    if (d.type === "Ray" && (b.time - a.t) * (z.t - a.t) < 0) return null;
    if (d.type === "Trend line" && (b.time - a.t) * (b.time - z.t) > 0)
      return null;
    const i = nearest(rows, a.t),
      j = nearest(rows, z.t);
    if (i === j || a.t < rows[0].time || z.t < rows[0].time) return null;
    return b.close - (a.p + ((z.p - a.p) * (rows.length - 1 - i)) / (j - i));
  }
  switch (rule.kind) {
    case "VWAP cross": {
      const v = volumeWeighted(rows).at(-1);
      return v ? b.close - v.mean : null;
    }
    case "EMA 9/20 cross":
      return rows.length >= 20 ? value("EMA9", 9) - value("EMA20", 20) : null;
    case "RSI above":
    case "RSI below": {
      const v = value("RSI", 14);
      return Number.isFinite(v)
        ? +(rule.kind === "RSI above" ? v >= rule.level : v <= rule.level)
        : null;
    }
    case "Volume spike": {
      const v = value("RVOL", 20);
      return Number.isFinite(v) ? +(v >= rule.level) : null;
    }
    case "Opening range break": {
      const [lo, hi] = compute("ORB", rows, { n: 15 }, tf);
      return Number.isFinite(lo?.at(-1))
        ? +(b.close < lo.at(-1) || b.close > hi.at(-1))
        : null;
    }
    default:
      return null;
  }
}
export function nearest(rows, t) {
  let l = 0,
    r = rows.length - 1;
  while (l < r) {
    const m = (l + r) >> 1;
    if (rows[m].time < t) l = m + 1;
    else r = m;
  }
  return l && Math.abs(rows[l - 1].time - t) < Math.abs(rows[l].time - t)
    ? l - 1
    : l;
}
export function advance(rule, prev, value, stamp, now, tf) {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(stamp) ||
    now - stamp > 30000 ||
    stamp > now + 1000 ||
    !periods[tf]
  )
    return null;
  if (prev && prev.stamp >= stamp) return prev;
  const binary =
    rule.privateStudy ||
    [
      "Zone entry",
      "RSI above",
      "RSI below",
      "Volume spike",
      "Opening range break",
    ].includes(rule.kind);
  const fire =
    !!prev &&
    stamp - prev.stamp <= 30000 &&
    (binary
      ? prev.value === 0 && value === 1
      : (prev.value < 0 && value >= 0) || (prev.value > 0 && value <= 0));
  return { value, stamp, fire };
}
