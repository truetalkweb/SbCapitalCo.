import PrivateLayer from "./PrivateLayer";
import { useLayoutEffect, useMemo, useState, useRef } from "react";
import { color, countFor, nearest, uid, isPlan } from "./model";
import { profile, session, periods } from "./studies";
import Shape from "./Shape";

function useViewport(chart, series, container, rows, settings) {
  const [rect, setRect] = useState(null);
  useLayoutEffect(() => {
    let pending,
      disposed = false,
      prev = "";
    const scale = chart.timeScale();
    function measure() {
      pending = null;
      if (disposed || !rows.length) return;
      const { width, height } = chart.paneSize(0);
      // Reserve space for the floating toolbar even after adding a study pane.
      const top = Math.min(
        0.32,
        Math.max(0.08, (settings.studies.custom?.show ? 94 : 62) / height),
      );
      const priceScale = series.priceScale();
      if (height && priceScale.options().scaleMargins.top !== top) {
        priceScale.applyOptions({ scaleMargins: { top, bottom: 0.22 } });
        schedule();
      }
      const start = scale.logicalToCoordinate(0),
        step = scale.logicalToCoordinate(1) - start;
      const sig = [
        width,
        height,
        start,
        step,
        series.priceToCoordinate(rows[0].close),
        series.priceToCoordinate(rows[0].close * 1.01),
      ].join(",");
      if (prev === sig || !width || !height || start === null || step <= 0)
        return;
      prev = sig;
      setRect({ width, height, start, step });
    }
    function schedule() {
      if (!disposed && !pending) pending = requestAnimationFrame(measure);
    }
    const onDrag = (e) => {
      if (e.buttons) schedule();
    };
    container.addEventListener("pointermove", onDrag, true);
    container.addEventListener("wheel", schedule, true);
    container.addEventListener("dblclick", schedule, true);
    container.addEventListener("pointerup", schedule, true);
    scale.subscribeVisibleLogicalRangeChange(schedule);
    const resize = new ResizeObserver(schedule);
    resize.observe(container);
    schedule();
    return () => {
      disposed = true;
      cancelAnimationFrame(pending);
      resize.disconnect();
      scale.unsubscribeVisibleLogicalRangeChange(schedule);
      container.removeEventListener("pointermove", onDrag, true);
      container.removeEventListener("wheel", schedule, true);
      container.removeEventListener("dblclick", schedule, true);
      container.removeEventListener("pointerup", schedule, true);
    };
  }, [chart, series, container, rows, settings]);
  return rect;
}
export default function Plot({
  frame,
  items,
  selected,
  select,
  tool,
  points,
  setPoints,
  commit,
  finish,
  magnet,
  settings,
  privateData,
  events,
  risk,
  cap,
  style,
}) {
  const { chart, series, container, rows, tf } = frame;
  const rect = useViewport(chart, series, container, rows, settings);
  const [hover, setHover] = useState(null);
  const dragging = useRef(null);
  const [move, setMove] = useState(null);
  const { width, height, start, step } = rect || {};
  const visible = useMemo(() => {
    if (!rect) return [];
    const from = Math.max(0, Math.floor(-start / step)),
      to = Math.min(rows.length, Math.ceil((width - start) / step) + 1);
    return rows.slice(from, to);
  }, [rect, rows, start, step, width]);
  const sessions = useMemo(() => {
    if (!rect || (!settings.shade && !events.length)) return [];
    const days = [];
    for (const b of visible) {
      const { key, m, close } = session(b.time);
      if (days.at(-1)?.key !== key)
        days.push({ key, pre: [], after: [], first: b.time });
      const day = days.at(-1);
      if (m < 570) day.pre.push(b.time);
      else if (m >= close) day.after.push(b.time);
      if (m === 570) day.open = b.time;
      if (m < close && m + periods[tf] / 60 >= close) day.close = b.time;
      if (m === close) day.close = b.time;
    }
    return days;
  }, [rect, visible, settings.shade, events, tf]);
  if (!rect || !rows.length) return null;
  const xAt = (t) =>
    t < rows[0].time
      ? start - step
      : t >= rows.at(-1).time + periods[tf]
        ? start + step * rows.length
        : start + step * nearest(rows, t);
  const project = ({ t, p }) => ({ x: xAt(t), y: series.priceToCoordinate(p) });
  function point(e, snap) {
    const box = container.getBoundingClientRect();
    const x = e.clientX - box.left,
      y = e.clientY - box.top;
    const i = Math.max(
      0,
      Math.min(rows.length - 1, Math.round((x - start) / step)),
    );
    const b = rows[i];
    let price = series.coordinateToPrice(y);
    if (snap)
      price = [b.low, b.open, b.close, b.high].sort(
        (a, b) => Math.abs(a - price) - Math.abs(b - price),
      )[0];
    return { t: b.time, p: Math.max(0.0001, +Number(price).toFixed(4)) };
  }
  function begin(e, d, handle) {
    if (tool || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    select(d.id);
    if (d.locked) return;
    e.currentTarget.ownerSVGElement.setPointerCapture(e.pointerId);
    dragging.current = { d, handle, from: point(e, false) };
  }
  function shift(e) {
    const { d, handle, from } = dragging.current;
    const current = point(e, magnet && handle >= 0);
    const by = nearest(rows, current.t) - nearest(rows, from.t);
    const next = d.points.map((a, i) => {
      if (handle >= 0) return i === handle ? current : a;
      const idx = Math.min(
        rows.length - 1,
        Math.max(0, nearest(rows, a.t) + by),
      );
      return {
        t: rows[idx].time,
        p: Math.max(0.0001, +(a.p + current.p - from.p).toFixed(4)),
      };
    });
    return { ...d, points: next };
  }
  function down(e) {
    if (!tool || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const p = point(e, magnet);
    const next = [...points, p];
    setHover(null);
    if (next.length === countFor(tool)) {
      const tint =
        tool === "Supply"
          ? "#f45767"
          : tool === "Demand"
            ? "#14c591"
            : style.color;
      finish({
        id: uid(),
        type: tool,
        points: next,
        width: style.width,
        color: tint,
        text: "",
      });
    } else setPoints(next);
  }
  const preview =
    tool && points.length
      ? {
          ...style,
          type: tool,
          points: [
            ...points,
            ...Array(countFor(tool) - points.length).fill(
              hover || points.at(-1),
            ),
          ],
        }
      : null;
  const bins = settings.studies.Profile?.show
    ? profile(
        visible,
        Math.min(
          120,
          Math.max(2, Math.round(+settings.studies.Profile.n || 24)),
        ),
      )
    : [];
  const max = Math.max(1, ...bins.map((b) => b.volume));
  const nativeAnchor = items.findLast(
    (d) => d.type === "Anchored VWAP" && !d.hidden,
  )?.id;
  const args = { nativeAnchor, project, rows, width, height, begin, risk, cap };
  return (
    <svg
      className="cp-plot"
      aria-label="Chart drawing surface"
      width={width}
      height={height}
      style={{
        pointerEvents: tool ? "auto" : "none",
        cursor: tool ? "crosshair" : "default",
      }}
      onPointerDown={down}
      onPointerMove={(e) => {
        if (dragging.current) setMove(shift(e));
        else if (tool && points.length) setHover(point(e, magnet));
      }}
      onPointerCancel={() => {
        dragging.current = null;
        setMove(null);
      }}
      onPointerUp={(e) => {
        if (dragging.current && move) commit(shift(e));
        dragging.current = null;
        setMove(null);
      }}
    >
      {privateData && (
        <PrivateLayer
          data={privateData}
          {...{ rows, series, start, step, width, height }}
        />
      )}
      {sessions.map((day) => (
        <g key={day.key} pointerEvents="none">
          {settings.shade && tf !== "1D" && (
            <>
              {[day.pre, day.after].map((a, i) =>
                a.length ? (
                  <rect
                    key={i}
                    x={xAt(a[0]) - step / 2}
                    width={a.length * step}
                    height={height}
                    fill={i ? "#a98cf5" : "#4c94ea"}
                    opacity=".09"
                  />
                ) : null,
              )}
              {[day.open, day.close].map(
                (t, i) =>
                  t && (
                    <g key={i}>
                      <line
                        x1={xAt(t)}
                        x2={xAt(t)}
                        y2={height}
                        stroke="#8097b4"
                        strokeOpacity=".45"
                        strokeDasharray="3 4"
                      />
                      <text
                        x={xAt(t) + 4}
                        y={height - 48}
                        fontSize="10"
                        fill="var(--pro-muted)"
                      >
                        {i ? "Close" : "Open"}
                      </text>
                    </g>
                  ),
              )}
            </>
          )}
          {events
            .filter((v) => v.date === day.key)
            .map((ev, i) => (
              <g
                key={i}
                style={{ pointerEvents: "auto" }}
                transform={
                  "translate(" +
                  Math.max(12, xAt(day.open || day.first)) +
                  " " +
                  (height - 66 - i * 22) +
                  ")"
                }
              >
                <title>
                  {ev.date +
                    " · " +
                    (ev.type === "E" ? "Reported EPS " : "Ex-dividend $") +
                    ev.value +
                    " · " +
                    ev.source}
                </title>
                <circle
                  r="9"
                  fill="var(--pro-bg)"
                  stroke={ev.type === "E" ? "#a88aff" : "#14c591"}
                />
                <text
                  y="4"
                  fontSize="10"
                  textAnchor="middle"
                  fill="var(--pro-text)"
                >
                  {ev.type}
                </text>
              </g>
            ))}
        </g>
      ))}
      {bins.map(({ price, size, volume }, i) => {
        const w = (volume / max) * Math.min(110, width * 0.17),
          y = series.priceToCoordinate(price + size / 2);
        return (
          <rect
            key={i}
            x={width - w}
            y={y}
            width={w}
            height={Math.max(
              1,
              series.priceToCoordinate(price - size / 2) - y - 1,
            )}
            fill={color(settings.studies.Profile?.color)}
            opacity=".27"
            pointerEvents="none"
          />
        );
      })}
      {settings.studies.Profile?.show && (
        <text
          fill="var(--pro-muted)"
          fontSize="10"
          x={width - 140}
          y={height - 12}
        >
          {bins.length
            ? "Profile · close estimate"
            : "Profile · missing volume"}
        </text>
      )}
      {items
        .filter(
          (d) =>
            !d.hidden &&
            (d.type !== "Anchored VWAP" || settings.studies.AVWAP?.show),
        )
        .map((d) => (
          <Shape
            key={d.id}
            d={move?.id === d.id ? move : d}
            {...args}
            selected={selected === d.id}
            preview={!!tool}
          />
        ))}
      {preview && <Shape d={preview} {...args} preview selected />}
      {tool && (
        <text
          x={width / 2}
          y={height - 28}
          textAnchor="middle"
          fill="var(--pro-text)"
          stroke="var(--pro-bg)"
          strokeWidth={4}
          paintOrder="stroke"
          fontSize="12"
        >
          {tool +
            " · " +
            (isPlan(tool)
              ? ["Entry", "Stop", "Target"][points.length]
              : "Point " + (points.length + 1) + " of " + countFor(tool)) +
            " · Esc to cancel"}
        </text>
      )}
    </svg>
  );
}
