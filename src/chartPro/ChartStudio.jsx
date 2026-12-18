import { usePrivateStudy } from "./usePrivateStudy";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  PencilRuler,
  SlidersHorizontal,
  Bell,
  Settings2,
  X,
  Undo2,
  Redo2,
  Magnet,
  MousePointer2,
  Layers,
  Maximize,
  Minimize,
  RotateCcw,
  Eye,
  EyeOff,
  Crosshair,
  TrendingUp,
  Square,
  Ruler,
  Type,
  MoveUpRight,
  Minus,
} from "lucide-react";
import { authenticatedFetch } from "../services/authenticatedRequest";
import { BROKER_API_URL } from "../config/terminalConfig";
import { PrivateChartContext } from "../services/privateChartContext";
import {
  StudioContext,
  defaults,
  groups,
  uid,
  validShape,
  advance,
  signal,
  canAlert,
} from "./model";
import { periods } from "./studies";
import { Studies, Inspector, Icon, Appearance, Alerts } from "./Panels";
import { useStudies } from "./useStudies";
import Plot from "./Plot";
import "./studio.css";

const empty = [],
  blank = {},
  sent = new Map();
function Clock({ time, tf }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.ceil(time + periods[tf] - now / 1000);
  if (!time || tf === "1D" || seconds <= 0 || seconds > periods[tf])
    return null;
  return (
    <span className="cp-clock" title="Time remaining in current bar">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}
function useAlerts(frame, rules, items, context, toast, privateData) {
  const states = useRef(new Map());
  const { tf, rows, evidence, replay, symbol } = frame;
  const notify = context.notify;
  useEffect(() => {
    const stamp = evidence?.tradeAt,
      now = Date.now();
    if (
      replay ||
      document.hidden ||
      !stamp ||
      evidence.isSynthetic ||
      evidence.degraded ||
      evidence.delayed ||
      evidence.cached ||
      ["stale", "unavailable", "simulated"].includes(evidence.quality) ||
      !rows.length ||
      stamp < rows.at(-1).time * 1000 ||
      stamp >= (rows.at(-1).time + periods[tf]) * 1000
    ) {
      states.current.clear();
      return;
    }
    for (const rule of rules) {
      if (rule.tf !== tf) continue;
      const key = rule.id;
      if (rule.privateStudy && !privateData) continue;
      const past = states.current.get(key);
      const current = advance(
        rule,
        past,
        rule.privateStudy
          ? Number(privateData.events.includes(rule.kind))
          : signal(rule, rows, items, tf),
        stamp,
        now,
        tf,
      );
      if (!current) {
        states.current.delete(key);
        continue;
      }
      if (current === past) continue;
      if (rule.privateStudy) {
        const bar = rows.at(-1).time;
        current.fire =
          current.value === 1 &&
          !!past &&
          stamp - past.stamp <= 30000 &&
          past.firedBar !== bar &&
          (past.value === 0 || past.bar !== bar);
        current.bar = bar;
        current.firedBar = current.fire ? bar : past?.firedBar;
      }
      states.current.set(key, current);
      if (!current.fire || sent.get(key) >= stamp - 30000) continue;
      sent.set(key, stamp);
      if (sent.size > 500) sent.delete(sent.keys().next().value);
      const detail =
        symbol + " · " + tf + " · " + rule.kind + " @ " + rows.at(-1).close;
      toast(detail);
      notify?.({
        symbol,
        title: "Chart alert",
        detail,
        type: "alert",
        status: "warning",
      });
    }
  }, [
    tf,
    rows,
    evidence,
    replay,
    symbol,
    items,
    rules,
    notify,
    toast,
    privateData,
  ]);
}
function useEvents(symbol, show) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!show) return;
    const ctrl = new AbortController();
    authenticatedFetch(
      BROKER_API_URL +
        "/api/private/chart-events/" +
        encodeURIComponent(symbol),
      { signal: ctrl.signal },
    )
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (!ctrl.signal.aborted && d.symbol === symbol) setResult(d);
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          setResult({ symbol, events: [], limited: true });
      });
    return () => ctrl.abort();
  }, [show, symbol]);
  return show && result?.symbol === symbol ? result : null;
}
export default function ChartStudio({ frame, theme, onInterval, indicators }) {
  const { container, chart, rows, tf, symbol, replay } = frame;
  const owner = useContext(PrivateChartContext);
  const app = useContext(StudioContext);
  const [local, setLocal] = useState({});
  const context = app || {
    workspace: local,
    change: setLocal,
    risk: 250,
    cap: 25000,
    ready: true,
  };
  const { workspace, change, risk, cap } = context;
  const settings = useMemo(() => {
    const s = { ...defaults, ...workspace.settings };
    s.studies = s.studies || {};
    s.favorites = Array.isArray(s.favorites)
      ? s.favorites.filter((t) => Object.hasOwn(periods, t))
      : [];
    for (const k of ["presets", "templates"])
      s[k] = Array.isArray(s[k])
        ? s[k].filter(
            (t) => typeof t?.name === "string" && (k === "templates" || t.all),
          )
        : [];
    return s;
  }, [workspace.settings]);
  const bookKey = replay ? "replay:" + symbol : symbol;
  const book = workspace.books?.[bookKey] || blank;
  const saved = useMemo(
    () => (Array.isArray(book.items) ? book.items : empty).filter(validShape),
    [book.items],
  );
  const items = useMemo(
    () =>
      replay
        ? saved.filter((d) =>
            d.points.every(
              (p) => p.t <= rows.at(-1)?.time && p.t >= rows[0]?.time,
            ),
          )
        : saved,
    [saved, replay, rows],
  );
  const rules = useMemo(
    () =>
      Array.isArray(book.rules)
        ? book.rules.filter(
            (r) => typeof r?.kind === "string" && typeof r.id === "string",
          )
        : empty,
    [book.rules],
  );
  const [panel, setPanel] = useState("");
  const [selected, setSelected] = useState("");
  const [tool, setTool] = useState("");
  const [points, setPoints] = useState([]);
  const [undo, setUndo] = useState([]);
  const [redo, setRedo] = useState([]);
  const [notice, setNotice] = useState("");
  const [focus, setFocus] = useState(false);
  const [rail, setRail] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [menu, setMenu] = useState(null);
  const timer = useRef();
  const toast = useCallback((text) => {
    clearTimeout(timer.current);
    setNotice(text);
    timer.current = setTimeout(() => setNotice(""), 4800);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const d = items.find((d) => d.id === selected);
  const anchor = hidden
    ? undefined
    : items.findLast((d) => d.type === "Anchored VWAP" && !d.hidden)?.points[0]
        .t;
  const computed = useStudies(frame, settings, anchor, settings.magnet);
  const events = useEvents(symbol, owner && settings.events && !replay);
  const custom = usePrivateStudy(
    owner,
    rows,
    settings.studies.custom,
    panel === "Studies" || panel === "Alerts",
    replay,
  );
  useAlerts(frame, rules, items, context, toast, custom.data);
  const patch = (values) =>
    change((prev) => ({ ...prev, settings: { ...prev.settings, ...values } }));
  function replace(next) {
    change((prev) => ({ ...prev, books: { ...prev.books, [bookKey]: next } }));
  }
  function save(values) {
    setUndo((h) => [book, ...h].slice(0, 40));
    setRedo([]);
    replace({ ...book, ...values });
  }
  function commit(item) {
    if (!validShape(item)) return;
    save({
      items: saved.some((d) => d.id === item.id)
        ? saved.map((d) => (d.id === item.id ? item : d))
        : [...saved, item],
    });
  }
  function history(reverse = false) {
    const [from, to, setFrom, setTo] = reverse
      ? [redo, undo, setRedo, setUndo]
      : [undo, redo, setUndo, setRedo];
    if (!from.length) return;
    replace(from[0]);
    setTo([book, ...to].slice(0, 40));
    setFrom(from.slice(1));
    cancel();
  }
  function cancel() {
    setSelected("");
    setPanel("");
    setPoints([]);
    setTool("");
    setMenu(null);
  }
  function remove() {
    if (!d || d.locked) return;
    save({
      items: saved.filter((i) => i.id !== selected),
      rules: rules.filter((r) => r.drawing !== selected),
    });
    cancel();
  }
  function start(type) {
    cancel();
    setTool(type);
    setRail(true);
    if (type === "Anchored VWAP")
      patch({
        studies: {
          ...settings.studies,
          AVWAP: { ...settings.studies.AVWAP, show: true },
        },
      });
  }
  function select(id) {
    setSelected(id);
    setPanel("Edit");
  }
  function finish(item) {
    commit(item);
    cancel();
    select(item.id);
  }
  function toggle(name) {
    cancel();
    setPanel(panel === name ? "" : name);
  }
  function arm(item) {
    const kind = ["Rectangle", "Demand", "Supply"].includes(item.type)
      ? "Zone entry"
      : "Line cross";
    if (!rules.some((r) => r.drawing === item.id && r.tf === tf))
      save({ rules: [...rules, { id: uid(), drawing: item.id, kind, tf }] });
    setPanel("Alerts");
  }
  function reset() {
    chart.priceScale("right").applyOptions({ autoScale: true });
    chart.timeScale().applyOptions({ barSpacing: 8, rightOffset: 5 });
    chart.timeScale().scrollToRealTime();
    setMenu(null);
  }
  useEffect(() => {
    const fullscreen = () => setFocus(document.fullscreenElement === container);
    const right = (e) => {
      if (e.target.closest(".cp-tools,.cp-pop")) return;
      e.preventDefault();
      const shape = e.target.closest(".cp-shape");
      setSelected(shape?.dataset.id || "");
      setPanel("");
      const b = container.getBoundingClientRect();
      setMenu({
        left: Math.max(3, Math.min(e.clientX - b.left, b.width - 192)),
        top: Math.max(3, Math.min(e.clientY - b.top, b.height - 216)),
      });
    };
    const double = (e) => {
      if (!e.target.closest(".cp-pop,.cp-tools,.cp-shape") && !tool) reset();
    };
    const dismiss = (e) => {
      if (!e.target.closest(".cp-pop,.cp-tools,.cp-shape") && !tool) cancel();
    };
    function keys(e) {
      if (
        !container.matches(":hover") &&
        !container.contains(document.activeElement)
      )
        return;
      if (e.key === "Escape") {
        cancel();
        return;
      }
      if (e.target.closest("input,textarea,select,[contenteditable]")) return;
      if (["Delete", "Backspace"].includes(e.key) && d) {
        e.preventDefault();
        remove();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        history(e.shiftKey);
      }
    }
    container.addEventListener("contextmenu", right);
    container.addEventListener("dblclick", double);
    container.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", keys);
    document.addEventListener("fullscreenchange", fullscreen);
    return () => {
      container.removeEventListener("contextmenu", right);
      container.removeEventListener("dblclick", double);
      container.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", keys);
      document.removeEventListener("fullscreenchange", fullscreen);
    };
  });
  const full = () => {
    (document.fullscreenElement
      ? document.exitFullscreen()
      : container.requestFullscreen?.()
    )?.catch(() => toast("Fullscreen unavailable"));
  };
  const tools = {
    Draw: PencilRuler,
    Studies: SlidersHorizontal,
    Alerts: Bell,
    Appearance: Settings2,
  };
  const selectedPanel = panel === "Edit" && d ? d.type : panel;
  const limited = rows.some((r) => r.volume == null);
  const volumeOn =
    indicators.vwap ||
    indicators.volume ||
    ["VWAP", "Bands", "AVWAP", "RVOL", "Profile"].some(
      (id) => settings.studies[id]?.show,
    );
  return (
    <div
      className="cp-root"
      data-chart-studio={symbol}
      style={{
        "--pro-bg": theme.background,
        "--pro-text": theme.text,
        "--pro-muted": theme.muted,
        "--pro-line": theme.border,
      }}
    >
      <Plot
        privateData={custom.display}
        {...{
          frame,
          items: hidden ? empty : items,
          selected,
          select,
          tool,
          points,
          setPoints,
          commit,
          finish,
          settings,
          risk,
          cap,
        }}
        magnet={settings.magnet}
        style={settings.pen || { color: "#38bdf8", width: 2 }}
        events={events?.events || empty}
      />
      <div className="cp-tools cp-top">
        {settings.countdown && !replay && (
          <Clock time={rows.at(-1)?.time} tf={tf} />
        )}
        {onInterval &&
          settings.favorites.map((t) => (
            <button
              key={t}
              className={"cp-fav " + (tf === t ? "active" : "")}
              onClick={() => onInterval(t)}
            >
              {t}
            </button>
          ))}
        {Object.entries(tools)
          .filter(([name]) => !replay || name !== "Alerts")
          .map(([name, Glyph]) => (
            <Icon
              key={name}
              label={"Chart Pro " + name}
              active={panel === name || (name === "Draw" && !!tool)}
              onClick={() => toggle(name)}
            >
              <Glyph />
              {["Draw", "Studies"].includes(name) && <span>{name}</span>}
            </Icon>
          ))}
        <Icon label={focus ? "Exit focus" : "Focus chart"} onClick={full}>
          {focus ? <Minimize /> : <Maximize />}
        </Icon>
      </div>
      <div className="cp-tools cp-rail">
        {owner && (
          <button
            type="button"
            aria-label="Private indicator"
            title={
              custom.enabled
                ? "Hide private indicator"
                : "Show private indicator"
            }
            aria-pressed={custom.enabled}
            className={"cp-icon cp-private" + (custom.enabled ? " active" : "")}
            onClick={() =>
              patch({
                studies: {
                  ...settings.studies,
                  custom: { ...settings.studies.custom, show: !custom.enabled },
                },
              })
            }
          >
            {custom.enabled ? <Eye /> : <EyeOff />}
            <span>ICT</span>
          </button>
        )}
        <Icon
          label="Drawing toolbar"
          active={rail}
          onClick={() => setRail(!rail)}
        >
          <PencilRuler />
        </Icon>
        {rail && (
          <>
            <Icon label="Pointer" onClick={cancel}>
              <MousePointer2 />
            </Icon>
            <Icon
              label="Crosshair"
              active={settings.crosshair}
              onClick={() => patch({ crosshair: !settings.crosshair })}
            >
              <Crosshair />
            </Icon>
            {Object.entries({
              "Trend line": TrendingUp,
              Horizontal: Minus,
              Rectangle: Square,
              Arrow: MoveUpRight,
              Text: Type,
              Ruler: Ruler,
            }).map(([name, Glyph]) => (
              <Icon
                key={name}
                active={tool === name}
                label={name}
                onClick={() => start(name)}
              >
                <Glyph />
              </Icon>
            ))}
            <Icon
              label="OHLC magnet"
              active={settings.magnet}
              onClick={() => patch({ magnet: !settings.magnet })}
            >
              <Magnet />
            </Icon>
            <Icon
              label="Undo"
              disabled={!undo.length}
              onClick={() => history()}
            >
              <Undo2 />
            </Icon>
            <Icon
              label="Redo"
              disabled={!redo.length}
              onClick={() => history(true)}
            >
              <Redo2 />
            </Icon>
            <Icon label="Drawing layers" onClick={() => toggle("Layers")}>
              <Layers />
            </Icon>
            <Icon
              label="Toggle all drawings"
              active={hidden}
              onClick={() => setHidden(!hidden)}
            >
              {hidden ? <EyeOff /> : <Eye />}
            </Icon>
          </>
        )}
      </div>
      {menu && (
        <div className="cp-pop cp-menu" style={menu}>
          <button onClick={reset}>
            <RotateCcw />
            Reset view
          </button>
          <button onClick={() => toggle("Draw")}>Drawing tools</button>
          <button onClick={() => toggle("Layers")}>Drawing layers</button>
          <button onClick={() => toggle("Studies")}>Studies</button>
          {!replay && (
            <button
              onClick={() =>
                d && canAlert(d.type)
                  ? (arm(d), setMenu(null))
                  : toggle("Alerts")
              }
            >
              Add alert
            </button>
          )}
          <button onClick={() => toggle("Appearance")}>Appearance</button>
        </div>
      )}
      {panel && !menu && (
        <section
          className="cp-pop"
          aria-label="Chart Pro panel"
          onKeyDown={(e) => {
            if (e.key === "Escape") cancel();
            e.stopPropagation();
          }}
        >
          <header>
            <strong>{selectedPanel}</strong>
            <small>
              {symbol} · {tf}
            </small>
            <Icon label="Close chart panel" onClick={() => setPanel("")}>
              <X />
            </Icon>
          </header>
          {panel === "Draw" && (
            <>
              <div className="cp-row">
                <button onClick={() => toggle("Layers")}>
                  Layers · {items.length}
                </button>
                <Icon
                  label="Snap to OHLC"
                  active={settings.magnet}
                  onClick={() => patch({ magnet: !settings.magnet })}
                >
                  <Magnet />
                </Icon>
                <Icon
                  label="Undo drawing"
                  disabled={!undo.length}
                  onClick={() => history()}
                >
                  <Undo2 />
                </Icon>
                <Icon
                  label="Redo drawing"
                  disabled={!redo.length}
                  onClick={() => history(true)}
                >
                  <Redo2 />
                </Icon>
              </div>
              {Object.entries(groups).map(([name, group]) => (
                <div key={name}>
                  <h4>{name}</h4>
                  <div className="cp-grid">
                    {group.map((t) => (
                      <button key={t} onClick={() => start(t)}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <small>
                Select a tool, then click each point on the chart. Esc cancels.
              </small>
            </>
          )}
          {panel === "Layers" && (
            <>
              <button onClick={() => setHidden(!hidden)}>
                {hidden ? "Show all" : "Hide all"}
              </button>
              {!items.length && <small>No drawings on {symbol} yet.</small>}
              {items.map((item, i) => (
                <div className="cp-line" key={item.id}>
                  <button onClick={() => select(item.id)}>
                    {i + 1} · {item.text || item.type}
                    {item.locked ? " · locked" : ""}
                  </button>
                  <Icon
                    label={"Visibility " + (i + 1)}
                    onClick={() => commit({ ...item, hidden: !item.hidden })}
                  >
                    {item.hidden ? <EyeOff /> : <Eye />}
                  </Icon>
                </div>
              ))}
            </>
          )}
          {panel === "Edit" && d && (
            <Inspector
              key={d.id}
              {...{
                d,
                commit,
                remove,
                settings,
                patch,
                context,
                arm,
                toast,
                symbol,
                replay,
              }}
              clone={() =>
                finish({
                  ...d,
                  id: uid(),
                  locked: false,
                  points: d.points.map((p) => ({
                    ...p,
                    p: +(p.p * 1.001).toFixed(4),
                  })),
                })
              }
            />
          )}
          {panel === "Studies" && (
            <Studies
              custom={custom}
              {...{ settings, patch, computed, start, anchor, tf }}
            />
          )}
          {panel === "Appearance" && (
            <Appearance
              {...{ settings, patch, onInterval }}
              privateChart={owner && !replay}
              eventsStatus={
                events
                  ? events.limited
                    ? "Partial provider coverage"
                    : events.events.length +
                      " reported events · Finnhub / Alpaca"
                  : "Checking providers…"
              }
            />
          )}
          {panel === "Alerts" && !replay && (
            <Alerts
              custom={custom}
              rules={rules}
              save={(next) => save({ rules: next })}
              drawings={items}
              tf={tf}
            />
          )}
        </section>
      )}
      <div className="cp-status">
        {custom.enabled && (
          <span>
            {custom.failed
              ? "Private study unavailable"
              : !custom.display
                ? "Updating study…"
                : custom.display.volumeAvailable !== false
                  ? "Private study"
                  : "Study · volume unavailable"}
          </span>
        )}
        {settings.mode === "Heikin-Ashi" && (
          <span>Heikin-Ashi · display only</span>
        )}
        {volumeOn && (
          <span>
            {limited
              ? "Volume incomplete"
              : frame.evidence?.iexFrom
                ? "IEX volume only"
                : "Feed volume"}
          </span>
        )}
        {computed.map(({ id, values, options, pane }) =>
          pane || id === "Profile" ? null : (
            <span key={id} style={{ color: options.color }}>
              {/^[ES]MA/.test(id) ? id.slice(0, 3) + options.n : id}{" "}
              {values[0]?.at(-1)?.toFixed(2) ?? "—"}
            </span>
          ),
        )}
      </div>
      {notice && (
        <div className="cp-notice" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
