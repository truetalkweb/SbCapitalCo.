import {
  getNyDateParts,
  formatDateKey,
  getUsEquitySession,
} from "../utils/marketSession.js";

export const periods = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "1H": 3600,
  "1D": 86400,
};
const dates = new Map();
export function session(time) {
  if (dates.has(time)) return dates.get(time);
  const d = new Date(time * 1000);
  const p = getNyDateParts(d);
  const key = formatDateKey(p.year, p.month, p.day);
  const m = p.hour * 60 + p.minute;
  const value = { key, m, close: getUsEquitySession(d).closeMinute };
  if (dates.size > 24000) dates.clear();
  dates.set(time, value);
  return value;
}
export const studies = [
  ...["EMA", "SMA"].flatMap((name) =>
    [9, 20, 50, 100, 200].map((n, i) => [
      name + n,
      name,
      n,
      ["#38bdf8", "#f59e0b", "#c084fc", "#2dd4bf", "#fa7185"][i],
    ]),
  ),
  ["BB", "Bollinger bands", 20, "#63a8ff"],
  ["Bands", "VWAP bands", 0, "#d08eff"],
  ["VWAP", "Session VWAP", 0, "#c084fc"],
  ["AVWAP", "Anchored VWAP", 0, "#25d9be"],
  ["ORB", "Opening range (min)", 15, "#eeb45c"],
  ["Trend", "Supertrend", 10, "#20be97"],
  ["Cloud", "Ichimoku", 9, "#8daafc"],
  ["Profile", "Volume profile", 24, "#38bdf8"],
  ["RSI", "RSI", 14, "#b599ff", true],
  ["MACD", "MACD", 12, "#38bdf8", true],
  ["ATR", "ATR", 14, "#ffa34d", true],
  ["RVOL", "Relative volume", 20, "#2dd4bf", true],
  ["Stoch", "Stochastic RSI", 14, "#d491fc", true],
  ["ADX", "ADX", 14, "#52baf8", true],
];
const valid = Number.isFinite;
const avg = (values) => values.reduce((s, v) => s + v, 0) / values.length;
function roll(a, n, fn = avg) {
  return a.map((_, i) => {
    if (i + 1 < n) return null;
    const window = a.slice(i - n + 1, i + 1);
    return window.every(valid) ? fn(window) : null;
  });
}
function smooth(a, n, k = 2 / (n + 1)) {
  let value = null,
    seed = [];
  return a.map((v) => {
    if (!valid(v)) {
      value = null;
      seed = [];
      return null;
    }
    if (value === null) {
      seed.push(v);
      if (seed.length < n) return null;
      value = avg(seed);
    } else value += k * (v - value);
    return value;
  });
}
function wilder(a, n) {
  return smooth(a, n, 1 / n);
}
export function volumeWeighted(data, anchor = null) {
  let day,
    weight = 0,
    mean = 0,
    sum = 0,
    unknown = false;
  return data.map((b) => {
    if (anchor != null && b.time < anchor) return null;
    const key = anchor ?? session(b.time).key;
    if (key !== day) {
      day = key;
      weight = 0;
      mean = 0;
      sum = 0;
      unknown = false;
    }
    const p = (b.high + b.low + b.close) / 3,
      v = b.volume;
    if (!valid(v) || v < 0 || !valid(p)) unknown = true;
    if (unknown) return null;
    if (v > 0) {
      const delta = p - mean;
      weight += v;
      mean += (v * delta) / weight;
      sum += v * delta * (p - mean);
    }
    return weight ? { mean, sd: Math.sqrt(Math.max(0, sum / weight)) } : null;
  });
}
export function heikin(data) {
  let last;
  return data.map((b) => {
    const close = (b.high + b.low + b.open + b.close) / 4;
    const open = last ? (last.open + last.close) / 2 : (b.open + b.close) / 2;
    last = {
      ...b,
      open,
      close,
      high: Math.max(open, close, b.high),
      low: Math.min(open, close, b.low),
    };
    return last;
  });
}
export function compute(id, data, opts = {}, tf = "1m") {
  const def = studies.find((d) => d[0] === id);
  if (!def || !data.length) return [];
  const n = Math.max(2, Math.min(500, Math.round(+opts.n || def[2])));
  const mult = Math.min(
    10,
    Math.max(0.1, +opts.mult || (id === "Trend" ? 3 : 2)),
  );
  const c = data.map((b) => b.close);
  if (id.startsWith("EMA")) return [smooth(c, n)];
  if (id.startsWith("SMA")) return [roll(c, n)];
  if (id === "BB") {
    const mid = roll(c, n),
      sd = roll(c, n, (a) => {
        const m = avg(a);
        return Math.sqrt(avg(a.map((x) => (x - m) ** 2)));
      });
    return [
      mid,
      ...[-1, 1].map((s) =>
        mid.map((v, i) => (valid(v) ? v + mult * s * sd[i] : null)),
      ),
    ];
  }
  if (id === "VWAP" || id === "AVWAP" || id === "Bands") {
    if (id === "AVWAP" && (!opts.anchor || opts.anchor < data[0].time))
      return [];
    const vw = volumeWeighted(data, id === "AVWAP" ? opts.anchor : null);
    return (id === "Bands" ? [-1, 1] : [0]).map((s) =>
      vw.map((v) => (v ? v.mean + v.sd * s * mult : null)),
    );
  }
  if (id === "ORB") {
    const step = periods[tf] / 60;
    if (!step || step > n || n % step || step >= 60) return [];
    let day, hi, lo, count;
    const levels = data.map((b) => {
      const { m, key } = session(b.time);
      if (day !== key) {
        day = key;
        hi = -Infinity;
        lo = Infinity;
        count = 0;
      }
      if (m >= 570 && m < 570 + n) {
        hi = Math.max(hi, b.high);
        lo = Math.min(lo, b.low);
        count++;
      }
      return m >= 570 + n && count === n / step ? [lo, hi] : [];
    });
    return [0, 1].map((j) => levels.map((a) => a[j] ?? null));
  }
  if (id === "Cloud") {
    const middle = (len) => {
      const h = roll(
          data.map((b) => b.high),
          len,
          (a) => Math.max(...a),
        ),
        l = roll(
          data.map((b) => b.low),
          len,
          (a) => Math.min(...a),
        );
      return h.map((v, i) => (valid(v) ? (v + l[i]) / 2 : null));
    };
    const fast = middle(n),
      base = middle(26),
      slow = middle(52);
    return [
      fast,
      base,
      c.map((_, i) =>
        valid(base[i - 26]) && valid(fast[i - 26])
          ? (fast[i - 26] + base[i - 26]) / 2
          : null,
      ),
      c.map((_, i) => slow[i - 26] ?? null),
      c.map((_, i) => c[i + 26] ?? null),
    ];
  }
  if (id === "RVOL") {
    const volumes = data.map((b) => b.volume);
    const means = roll(volumes, n);
    return [
      volumes.map((v, i) =>
        valid(v) && means[i - 1] > 0 ? v / means[i - 1] : null,
      ),
    ];
  }
  if (id === "MACD") {
    const slow = smooth(
      c,
      Math.max(n + 1, Math.min(500, Math.round(+opts.slow || 26))),
    );
    const diff = smooth(c, n).map((v, i) =>
      valid(slow[i]) ? v - slow[i] : null,
    );
    const signal = smooth(
      diff,
      Math.max(2, Math.min(500, Math.round(+opts.signal || 9))),
    );
    return [
      diff,
      signal,
      diff.map((v, i) => (valid(signal[i]) ? v - signal[i] : null)),
    ];
  }
  if (id === "RSI" || id === "Stoch") {
    const delta = c.map((v, i) => (i ? v - c[i - 1] : null));
    const [gain, loss] = [1, -1].map((s) =>
      wilder(
        delta.map((v) => (valid(v) ? Math.max(0, v * s) : null)),
        n,
      ),
    );
    const rsi = gain.map((v, i) =>
      !valid(v) ? null : v + loss[i] === 0 ? 50 : (100 * v) / (v + loss[i]),
    );
    if (id === "RSI") return [rsi];
    const k = roll(
      roll(rsi, n, (a) => {
        const min = Math.min(...a);
        return (100 * (a.at(-1) - min)) / (Math.max(...a) - min || 1);
      }),
      3,
    );
    return [k, roll(k, 3)];
  }
  const atr = wilder(
    data.map(
      (b, i) =>
        Math.max(b.high, c[i - 1] ?? b.high) -
        Math.min(b.low, c[i - 1] ?? b.low),
    ),
    n,
  );
  if (id === "ATR") return [atr];
  if (id === "ADX") {
    const [up, down] = [1, -1].map((s) =>
      wilder(
        data.map((b, i) => {
          if (!i) return null;
          const u = b.high - data[i - 1].high,
            d = data[i - 1].low - b.low;
          return s === 1 ? (u > d && u > 0 ? u : 0) : d > u && d > 0 ? d : 0;
        }),
        n,
      ),
    );
    return [
      wilder(
        up.map((v, i) =>
          valid(v) ? (100 * Math.abs(v - down[i])) / (v + down[i] || 1) : null,
        ),
        n,
      ),
    ];
  }
  if (id === "Trend") {
    let top,
      bottom,
      rising = false;
    return [
      data.map((b, i) => {
        if (!valid(atr[i])) return null;
        const mid = (b.high + b.low) / 2,
          upper = mid + mult * atr[i],
          lower = mid - mult * atr[i];
        top =
          top === undefined || c[i - 1] > top ? upper : Math.min(top, upper);
        bottom =
          bottom === undefined || c[i - 1] < bottom
            ? lower
            : Math.max(bottom, lower);
        rising = rising ? b.close >= bottom : b.close > top;
        return rising ? bottom : top;
      }),
    ];
  }
  return [];
}
export function profile(data, count) {
  if (!data.length || data.some((b) => !valid(b.volume))) return [];
  const lo = Math.min(...data.map((b) => b.low)),
    hi = Math.max(...data.map((b) => b.high));
  const size = (hi - lo || 0.01) / count;
  const bins = Array.from({ length: count }, (_, i) => ({
    price: lo + size * (i + 0.5),
    volume: 0,
    size,
  }));
  for (const b of data)
    bins[Math.min(count - 1, Math.floor((b.close - lo) / size))].volume +=
      b.volume;
  return bins;
}
