import assert from "node:assert/strict";
import test from "node:test";
import {
  compute,
  heikin,
  studies,
  profile,
  volumeWeighted,
} from "../src/chartPro/studies.js";
import {
  signal,
  advance,
  plan,
  dayLevels,
  tools,
  countFor,
  validShape,
} from "../src/chartPro/model.js";
import { calculateVWAP } from "../src/indicators/chartIndicators.js";
import { createWorkspacePayload } from "../src/services/workspacePayloadPolicy.js";
import { getWorkspaceFingerprint } from "../src/services/workspacePersistencePolicy.js";

const open = Date.parse("2026-12-16T14:30:00Z") / 1000;
const rows = Array.from({ length: 300 }, (_, i) => ({
  time: open + i * 60,
  open: 10 + i,
  high: 11 + i,
  low: 9 + i,
  close: 10 + i,
  volume: 100,
}));
test("missing volume does not erase an earlier VWAP or poison the next session", () => {
  const data = [
    rows[0],
    { ...rows[1], volume: null },
    rows[2],
    { ...rows[3], time: open + 86400 },
  ];
  assert.deepEqual(
    calculateVWAP(data).map((x) => x.value),
    [10, 13],
  );
  assert.deepEqual(
    volumeWeighted(data).map((v) => v?.mean),
    [10, undefined, undefined, 13],
  );
  assert.equal(volumeWeighted(rows.slice(0, 2))[1].sd, 0.5);
  assert.equal(volumeWeighted(data, rows[0].time).at(-1), null);
  assert.equal(compute("AVWAP", rows, { anchor: rows[20].time })[0][21], 30.5);
  assert.deepEqual(profile(data, 8), []);
  assert.equal(
    profile(rows, 20).reduce((v, b) => v + b.volume, 0),
    30000,
  );
});
test("rolling and Wilder studies match a linear series, including warmup", () => {
  const last = (id) => compute(id, rows)[0].at(-1);
  assert.equal(last("SMA20"), 299.5);
  assert.equal(last("EMA9"), 305);
  assert.equal(last("RSI"), 100);
  assert.equal(last("ATR"), 2);
  assert.equal(last("RVOL"), 1);
  assert.equal(last("ADX"), 100);
  assert.equal(last("MACD"), 7);
  assert.equal(last("Trend"), 303);
  assert.equal(last("Cloud"), 305);
  assert.equal(last("Stoch"), 0);
  assert.equal(compute("RSI", rows)[0][13], null);
  assert.equal(compute("BB", rows)[1].at(-1), 299.5 - 2 * Math.sqrt(33.25));
  for (const [id] of studies) {
    if (["AVWAP", "Profile"].includes(id)) continue;
    const data = compute(id, rows);
    assert.ok(data[0].some(Number.isFinite), id);
    for (const line of data) {
      assert.equal(line.length, rows.length);
      assert.ok(line.every((v) => v === null || Number.isFinite(v)));
    }
  }
});
test("session levels and opening range require an actual opening window", () => {
  const [lo, hi] = compute("ORB", rows);
  assert.equal(lo[14], null);
  assert.equal(hi[15], 25);
  assert.equal(lo[15], 9);
  assert.equal(compute("ORB", rows.slice(1))[0].at(-1), null);
  assert.deepEqual(compute("ORB", rows, {}, "1H"), []);
  assert.deepEqual(
    dayLevels([...rows, { ...rows[0], time: open + 86400 - 3600 }], "1m"),
    { PDH: 310, PDL: 9, PMH: 11, PML: 9 },
  );
});
test("display data is separate from execution prices", () => {
  const src = rows.slice(0, 4).map((b) => Object.freeze({ ...b }));
  assert.equal(heikin(src)[2].open, 10.5);
  assert.equal(src[2].open, 12);
});
test("long and short respect dollar caps, direction, quantity, and independent saved drawings", () => {
  const shape = {
    id: "example",
    type: "Long",
    points: [152, 151, 155].map((p) => ({ p, t: open })),
  };
  const p = plan(shape, 100, 25000);
  assert.deepEqual(
    [p.quantity, p.risk, p.reward, p.ratio, p.notional],
    [100, 100, 300, 3, 15200],
  );
  assert.equal(plan({ ...shape, type: "Short" }, 100, 25000), null);
  assert.equal(
    plan(
      {
        ...shape,
        type: "Short",
        points: [152, 153, 149].map((p) => ({ p, t: open })),
      },
      100,
      1520,
    ).quantity,
    10,
  );
  for (const type of tools)
    assert.ok(
      validShape({
        ...shape,
        type,
        points: shape.points.slice(0, countFor(type)),
      }),
    );
  const chartPro = {
    books: { NVDA: { items: [shape] } },
    settings: { mode: "Area" },
  };
  const restored = JSON.parse(
    getWorkspaceFingerprint(createWorkspacePayload({ chartPro })),
  );
  assert.deepEqual(restored.chartPro, chartPro);
  assert.equal(restored.chartPro.books.AMD, undefined);
});
test("alerts require a crossing on fresh observations, reject stale updates and ignore duplicates", () => {
  const rule = { kind: "Line cross", drawing: "one" },
    ms = open * 1000;
  const shapes = [
    { id: "one", type: "Horizontal", points: [{ t: open, p: 11 }] },
  ];
  const prev = advance(
    rule,
    null,
    signal(rule, rows.slice(0, 1), shapes, "1m"),
    ms,
    ms,
    "1m",
  );
  const next = advance(
    rule,
    prev,
    signal(rule, rows.slice(0, 2), shapes, "1m"),
    ms + 5000,
    ms + 5000,
    "1m",
  );
  assert.ok(next.fire);
  assert.equal(advance(rule, next, 2, ms + 5000, ms + 5000, "1m"), next);
  assert.equal(advance(rule, next, 3, ms + 6000, ms + 60000, "1m"), null);
  assert.equal(
    advance(
      { kind: "Zone entry" },
      { stamp: ms, value: 0 },
      1,
      ms + 1,
      ms + 1,
      "1m",
    ).fire,
    true,
  );
  assert.equal(signal({ kind: "Volume spike", level: 2 }, rows, [], "1m"), 0);
  assert.equal(signal({ kind: "RSI above", level: 70 }, rows, [], "1m"), 1);
  assert.equal(signal({ kind: "Opening range break" }, rows, [], "1m"), 1);
});
