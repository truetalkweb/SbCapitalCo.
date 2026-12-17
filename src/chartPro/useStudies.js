import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  LineSeries,
  AreaSeries,
  HistogramSeries,
  PriceScaleMode,
  LineStyle,
  CrosshairMode,
} from "lightweight-charts";
import { color, dayLevels } from "./model";
import { compute, heikin, studies, session, periods } from "./studies";

const aligned = (rows, values, reset) =>
  rows.map((b, i) => {
    if (!Number.isFinite(values[i])) return { time: b.time };
    const point = { time: b.time, value: values[i] };
    if (
      reset &&
      rows[i + 1] &&
      (!Number.isFinite(values[i + 1]) ||
        session(b.time).key !== session(rows[i + 1].time).key)
    )
      point.color = "transparent";
    return point;
  });
export function useStudies(frame, settings, anchor, magnet) {
  const { chart, series, rows, tf, container } = frame;
  const {
    mode,
    up,
    down,
    scale,
    crosshair,
    link,
    levels,
    studies: options,
  } = settings;
  const registry = useRef([]);
  const config = useMemo(
    () =>
      studies
        .filter(([id]) => options[id]?.show && id !== "Profile")
        .map(([id, name, period, tint, pane]) => {
          const o = options[id];
          return {
            id,
            name,
            pane,
            options: { ...o, n: o.n || period, color: color(o.color || tint) },
          };
        }),
    [options],
  );
  const computed = useMemo(
    () =>
      config.map((item) => ({
        ...item,
        values: compute(item.id, rows, { ...item.options, anchor }, tf),
      })),
    [config, rows, tf, anchor],
  );
  const layout = computed.map((i) => i.id + "-" + i.values.length).join(",");
  useLayoutEffect(() => {
    chart
      .priceScale("right")
      .applyOptions({
        mode:
          scale === "Log"
            ? PriceScaleMode.Logarithmic
            : scale === "Percent"
              ? PriceScaleMode.Percentage
              : PriceScaleMode.Normal,
      });
    chart.applyOptions({
      crosshair: {
        mode: magnet ? CrosshairMode.Magnet : CrosshairMode.Normal,
        horzLine: { visible: crosshair, labelVisible: crosshair },
        vertLine: { visible: crosshair, labelVisible: crosshair },
      },
    });
  }, [chart, scale, magnet, crosshair]);
  useLayoutEffect(() => {
    const line = mode === "Line" || mode === "Area";
    const pos = color(up),
      neg = color(down);
    const fill = line ? "transparent" : pos,
      fall = line ? "transparent" : neg;
    series.applyOptions({
      upColor: mode === "Hollow" ? "transparent" : fill,
      downColor: fall,
      borderUpColor: fill,
      borderDownColor: fall,
      wickUpColor: fill,
      wickDownColor: fall,
    });
    series.setData(mode === "Heikin-Ashi" ? heikin(rows) : rows);
    if (!line) return;
    const overlay = chart.addSeries(mode === "Area" ? AreaSeries : LineSeries, {
      color: pos,
      lineColor: pos,
      topColor: pos + "55",
      bottomColor: pos + "04",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    overlay.setData(rows.map((b) => ({ time: b.time, value: b.close })));
    return () => chart.removeSeries(overlay);
  }, [chart, mode, up, down, series, rows]);
  useLayoutEffect(() => {
    if (!levels) return;
    const lines = Object.entries(dayLevels(rows, tf))
      .filter(([, price]) => Number.isFinite(price))
      .map(([title, price]) =>
        series.createPriceLine({
          title,
          price,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          color: title.startsWith("PM") ? "#bf90fa" : "#459ce8",
        }),
      );
    return () => lines.forEach((l) => series.removePriceLine(l));
  }, [levels, series, rows, tf]);
  useLayoutEffect(() => {
    const created = [];
    registry.current = created;
    return () => {
      for (const item of created.slice().reverse()) chart.removeSeries(item);
      registry.current = [];
    };
  }, [chart, layout]);
  useLayoutEffect(() => {
    let pane = 0,
      index = 0;
    const init = !registry.current.length;
    for (const { id, name, options: o, values, pane: separate } of computed) {
      if (separate && values.length) pane++;
      values.forEach((values, j) => {
        const style = {
          color:
            j === 1
              ? "#f19a55"
              : j === 2
                ? "#6292c9"
                : j === 3
                  ? "#dd667a"
                  : o.color,
          lineWidth: Math.max(1, Math.min(4, Math.round(o.width || 2))),
          title: j ? "" : name + (o.n ? " " + o.n : ""),
          lastValueVisible: !!separate && !j,
          priceLineVisible: false,
          crosshairMarkerVisible: false,
          priceFormat: { type: "price", precision: 2, minMove: 0.01 },
        };
        let item = registry.current[index];
        if (!item) {
          item = chart.addSeries(
            id === "MACD" && j === 2 ? HistogramSeries : LineSeries,
            style,
            separate ? pane : 0,
          );
          registry.current.push(item);
        } else item.applyOptions(style);
        item.setData(
          aligned(rows, values, ["VWAP", "Bands", "ORB"].includes(id)),
        );
        index++;
      });
    }
    if (init && pane)
      chart.panes().forEach((p, i) => p.setStretchFactor(i ? 1 : 3));
  }, [chart, computed, rows, layout]);
  useEffect(() => {
    if (!link || frame.replay) return;
    let sending = false;
    function handle(p) {
      if (sending || !p.sourceEvent) return;
      window.dispatchEvent(
        new CustomEvent("sb-crosshair", { detail: { chart, t: p.time } }),
      );
    }
    function receive({ detail }) {
      if (detail.chart === chart) return;
      sending = true;
      try {
        const b = rows.findLast((b) => b.time <= detail.t);
        if (b && detail.t < rows.at(-1)?.time + periods[tf]) {
          chart.setCrosshairPosition(b.close, b.time, series);
          container.dataset.linkedTime = String(b.time);
        } else {
          chart.clearCrosshairPosition();
          delete container.dataset.linkedTime;
        }
      } finally {
        sending = false;
      }
    }
    const leave = () =>
      window.dispatchEvent(
        new CustomEvent("sb-crosshair", { detail: { chart } }),
      );
    container.addEventListener("pointerleave", leave);
    chart.subscribeCrosshairMove(handle);
    window.addEventListener("sb-crosshair", receive);
    return () => {
      container.removeEventListener("pointerleave", leave);
      delete container.dataset.linkedTime;
      chart.unsubscribeCrosshairMove(handle);
      window.removeEventListener("sb-crosshair", receive);
    };
  }, [link, chart, rows, series, frame.replay, container, tf]);
  return computed;
}
