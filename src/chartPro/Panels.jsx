import { useState } from "react";
import {
  Trash2,
  Copy,
  Lock,
  Unlock,
  EyeOff,
  Eye,
  Bell,
  ArrowUpRight,
  BookOpen,
} from "lucide-react";
import { color, plan, isPlan, canAlert, conditions, uid } from "./model";
import { studies, periods } from "./studies";

export function Icon({ label, children, active, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={"cp-icon" + (active ? " active" : "")}
      {...props}
    >
      {children}
    </button>
  );
}
function Toggle({ label, checked, change }) {
  return (
    <label className="cp-line">
      {label}
      <input
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(e) => change(e.target.checked)}
      />
    </label>
  );
}
function Numeric({ label, value, onChange, min = 1, max = 500, step = 1 }) {
  return (
    <label className="cp-line">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value ?? ""}
        onChange={(e) =>
          onChange(e.target.value === "" ? "" : Math.min(max, +e.target.value))
        }
        onBlur={() =>
          onChange(
            Math.max(
              min,
              Math.min(max, step === 1 ? Math.round(+value) : +value),
            ),
          )
        }
      />
    </label>
  );
}
function Pen({ value, patch }) {
  return (
    <div className="cp-row">
      <input
        aria-label="Stroke color"
        type="color"
        value={color(value.color)}
        onChange={(e) => patch({ color: e.target.value })}
      />
      <select
        aria-label="Stroke width"
        value={value.width || 2}
        onChange={(e) => patch({ width: +e.target.value })}
      >
        {[1, 2, 3, 4].map((v) => (
          <option value={v} key={v}>
            {v} px
          </option>
        ))}
      </select>
    </div>
  );
}
export function Studies({
  custom,
  settings,
  patch,
  computed,
  start,
  anchor,
  tf,
}) {
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState("");
  const [name, setName] = useState("");
  const all = settings.studies;
  const presets = settings.presets || [];
  return (
    <>
      <input
        aria-label="Find indicator"
        placeholder="Find indicator…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <details>
        <summary>Study presets · {presets.length}</summary>
        <div className="cp-row">
          <input
            aria-label="Preset name"
            value={name}
            placeholder="Preset name"
            maxLength={32}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            disabled={!name.trim()}
            onClick={() => {
              patch({
                presets: [
                  { name: name.trim(), all },
                  ...presets.filter((p) => p.name !== name.trim()),
                ].slice(0, 12),
              });
              setName("");
            }}
          >
            Save
          </button>
        </div>
        {presets.map((p, i) => (
          <div className="cp-line" key={i}>
            <button onClick={() => patch({ studies: p.all })}>{p.name}</button>
            <Icon
              label={"Remove " + p.name}
              onClick={() => patch({ presets: presets.filter((a) => a !== p) })}
            >
              <Trash2 />
            </Icon>
          </div>
        ))}
      </details>
      <PrivateSettings
        custom={custom}
        search={search}
        value={all.custom}
        update={(custom) => patch({ studies: { ...all, custom } })}
      />
      {studies
        .filter(([id, title]) =>
          (id + " " + title).toLowerCase().includes(search.toLowerCase()),
        )
        .map(([id, title, n, tint, pane]) => {
          const o = { color: tint, n, ...all[id] };
          function update(values) {
            patch({ studies: { ...all, [id]: { ...o, ...values } } });
          }
          const current = computed.find((x) => x.id === id)?.values[0]?.at(-1);
          const missing =
            o.show && id !== "Profile" && !Number.isFinite(current);
          return (
            <div className="cp-study" key={id}>
              <div className="cp-row">
                <input
                  type="checkbox"
                  aria-label={"Enable " + id}
                  checked={Boolean(o.show)}
                  onChange={(e) => {
                    update({ show: e.target.checked });
                    if (e.target.checked && id === "AVWAP" && !anchor)
                      start("Anchored VWAP");
                  }}
                />
                <button
                  className="cp-name"
                  onClick={() => setEdit(edit === id ? "" : id)}
                >
                  <i style={{ background: color(o.color) }} />
                  {title} {o.n || ""}
                </button>
                <small>
                  {Number.isFinite(current)
                    ? current.toFixed(2)
                    : pane
                      ? "Pane"
                      : ""}
                </small>
                <button
                  aria-label={"Configure " + id}
                  onClick={() => setEdit(edit === id ? "" : id)}
                >
                  {edit === id ? "−" : "+"}
                </button>
              </div>
              {missing && (
                <small>
                  {id === "AVWAP"
                    ? "Select a visible anchor with complete volume"
                    : id === "ORB"
                      ? "Needs a complete opening range on a smaller interval"
                      : "Insufficient history or volume"}
                </small>
              )}
              {edit === id && (
                <div className="cp-inset">
                  {!!n && (
                    <Numeric
                      label={
                        id === "Profile"
                          ? "Rows"
                          : id === "ORB"
                            ? "Minutes"
                            : "Period"
                      }
                      value={o.n}
                      min={2}
                      max={id === "Profile" ? 120 : 500}
                      onChange={(v) => update({ n: v })}
                    />
                  )}
                  {["BB", "Trend", "Bands"].includes(id) && (
                    <Numeric
                      label="Multiplier"
                      value={o.mult ?? (id === "Trend" ? 3 : 2)}
                      step={0.1}
                      min={0.1}
                      max={10}
                      onChange={(v) => update({ mult: v })}
                    />
                  )}
                  {id === "MACD" && (
                    <>
                      <Numeric
                        label="Slow"
                        min={+o.n + 1}
                        value={o.slow ?? 26}
                        onChange={(v) => update({ slow: v })}
                      />
                      <Numeric
                        label="Signal"
                        value={o.signal ?? 9}
                        min={2}
                        onChange={(v) => update({ signal: v })}
                      />
                    </>
                  )}
                  {id === "AVWAP" && (
                    <button
                      onClick={() => {
                        update({ show: true });
                        start("Anchored VWAP");
                      }}
                    >
                      Pick anchor
                    </button>
                  )}
                  <Pen value={o} patch={update} />
                  {id === "Profile" && (
                    <small>
                      Visible bars grouped by close. Estimated volume
                      distribution.
                    </small>
                  )}
                  {id === "Cloud" && (
                    <small>
                      Conversion, base, spans and lagging close. Spans stop at
                      the last visible bar.
                    </small>
                  )}
                  {id === "RVOL" && (
                    <small>
                      Bar volume divided by the previous period’s mean bar
                      volume.
                    </small>
                  )}
                  {id === "ORB" && (
                    <small>
                      Starts at 09:30 ET. Select minutes divisible by{" "}
                      {periods[tf] / 60}.
                    </small>
                  )}
                </div>
              )}
            </div>
          );
        })}
    </>
  );
}
export function Appearance({
  settings: s,
  patch,
  eventsStatus,
  privateChart,
  onInterval,
}) {
  return (
    <>
      {[
        ["mode", "Style", ["Candles", "Hollow", "Line", "Area", "Heikin-Ashi"]],
        ["scale", "Price scale", ["Linear", "Percent", "Log"]],
      ].map(([key, name, items]) => (
        <label key={key} className="cp-line">
          {name}
          <select
            aria-label={name}
            value={s[key]}
            onChange={(e) => patch({ [key]: e.target.value })}
          >
            {items.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
      ))}
      {["up", "down"].map((k) => (
        <label className="cp-line" key={k}>
          {k === "up" ? "Bullish" : "Bearish"}
          <input
            type="color"
            value={color(s[k])}
            onChange={(e) => patch({ [k]: e.target.value })}
          />
        </label>
      ))}
      {[
        ["crosshair", "Crosshair"],
        ["link", "Link crosshairs"],
        ["countdown", "Bar countdown"],
        ["shade", "Sessions and market boundaries"],
        ["levels", "Previous day and premarket levels"],
      ].map(([k, label]) => (
        <Toggle
          key={k}
          label={label}
          checked={s[k]}
          change={(v) => patch({ [k]: v })}
        />
      ))}
      {privateChart && (
        <>
          <Toggle
            label="Earnings and ex-dividends"
            checked={s.events}
            change={(v) => patch({ events: v })}
          />
          {s.events && <small>{eventsStatus}</small>}
        </>
      )}
      {onInterval && (
        <>
          <h4>Favorite intervals</h4>
          <div className="cp-row">
            {Object.keys(periods).map((tf) => (
              <button
                key={tf}
                className={s.favorites.includes(tf) ? "active" : ""}
                onClick={() =>
                  patch({
                    favorites: s.favorites.includes(tf)
                      ? s.favorites.filter((v) => v !== tf)
                      : [...s.favorites, tf],
                  })
                }
              >
                {tf}
              </button>
            ))}
          </div>
        </>
      )}
      <small>
        Double-click the plot to reset. Session levels use loaded bars in New
        York time. Heikin-Ashi affects display only.
      </small>
    </>
  );
}

export function Inspector({
  d,
  commit,
  remove,
  clone,
  settings,
  patch,
  context,
  arm,
  toast,
  symbol,
  replay,
}) {
  const update = (values) => commit({ ...d, ...values });
  const setup = plan(d, context.risk, context.cap);
  const [template, setTemplate] = useState("");
  return (
    <>
      <div className="cp-row">
        <Icon
          label={d.locked ? "Unlock" : "Lock"}
          active={d.locked}
          onClick={() => update({ locked: !d.locked })}
        >
          {d.locked ? <Unlock /> : <Lock />}
        </Icon>
        <Icon
          label={d.hidden ? "Show" : "Hide"}
          onClick={() => update({ hidden: !d.hidden })}
        >
          {d.hidden ? <Eye /> : <EyeOff />}
        </Icon>
        <Icon label="Duplicate" onClick={clone}>
          <Copy />
        </Icon>
        {canAlert(d.type) && !replay && (
          <Icon label="Alert on drawing" onClick={() => arm(d)}>
            <Bell />
          </Icon>
        )}
        <Icon label="Delete drawing" disabled={d.locked} onClick={remove}>
          <Trash2 />
        </Icon>
      </div>
      <fieldset disabled={d.locked}>
        <input
          aria-label="Annotation"
          maxLength={160}
          placeholder="Add a label or note"
          value={d.text || ""}
          onChange={(e) => update({ text: e.target.value })}
        />
        <Pen value={d} patch={update} />
        {d.points.map((p, i) => (
          <label key={i} className="cp-line">
            {isPlan(d.type)
              ? ["Entry", "Stop", "Target"][i]
              : "Point " + (i + 1)}
            <input
              type="number"
              aria-label={"Price " + (i + 1)}
              step="any"
              key={p.p}
              defaultValue={p.p}
              onBlur={(e) => {
                if (+e.target.value > 0)
                  update({
                    points: d.points.map((v, j) =>
                      i === j ? { ...v, p: +e.target.value } : v,
                    ),
                  });
                else e.target.value = p.p;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.target.blur();
              }}
            />
          </label>
        ))}
      </fieldset>
      {isPlan(d.type) &&
        (setup ? (
          <div className="cp-inset">
            <strong>
              {setup.quantity} shares · {setup.ratio.toFixed(2)}R
            </strong>
            <div className="cp-line">
              Notional <b>${setup.notional.toFixed(2)}</b>
            </div>
            <div className="cp-line">
              Risk{" "}
              <b style={{ color: "#f46778" }}>
                ${setup.risk.toFixed(2)} · {setup.percent.toFixed(2)}%
              </b>
            </div>
            <div className="cp-line">
              Reward{" "}
              <b style={{ color: "#19bf95" }}>
                ${setup.reward.toFixed(2)} · {setup.upside.toFixed(2)}%
              </b>
            </div>
            <small>
              Risk budget ${context.risk} · order cap ${context.cap}. Price
              change from entry, before fees and slippage.
            </small>
            {!replay && context.userId && (
              <div className="cp-row">
                <button
                  disabled={!setup.quantity}
                  onClick={() => {
                    context.review(symbol, setup);
                    toast("Paper draft prepared");
                  }}
                >
                  <ArrowUpRight />
                  Paper review
                </button>
                <button
                  disabled={!setup.quantity}
                  onClick={() => {
                    context.savePlan(symbol, setup);
                    toast("Journal note saved");
                  }}
                >
                  <BookOpen />
                  Journal
                </button>
              </div>
            )}
          </div>
        ) : (
          <small>
            Place the stop on the loss side of entry and the target on the
            profit side.
          </small>
        ))}
      <details>
        <summary>Drawing templates</summary>
        <div className="cp-row">
          <input
            aria-label="Template name"
            maxLength={24}
            value={template}
            placeholder="Style name"
            onChange={(e) => setTemplate(e.target.value)}
          />
          <button
            disabled={!template.trim()}
            onClick={() => {
              patch({
                templates: [
                  { name: template.trim(), color: d.color, width: d.width },
                  ...settings.templates.filter(
                    (t) => t.name !== template.trim(),
                  ),
                ].slice(0, 12),
              });
              setTemplate("");
            }}
          >
            Save
          </button>
        </div>
        {settings.templates.map((t) => (
          <div className="cp-line" key={t.name}>
            <button
              disabled={d.locked}
              onClick={() => update({ color: t.color, width: t.width })}
            >
              {t.name}
            </button>
            <Icon
              label="Remove template"
              onClick={() =>
                patch({ templates: settings.templates.filter((v) => v !== t) })
              }
            >
              <Trash2 />
            </Icon>
          </div>
        ))}
      </details>
    </>
  );
}
export function Alerts({ custom, rules, save, drawings, tf }) {
  const [kind, setKind] = useState(conditions[0]);
  const [level, setLevel] = useState(70);
  return (
    <>
      <small>
        Monitors this symbol and interval while a live chart is open and
        visible. Requires fresh trades. Notifications appear here and in
        Activity.
      </small>
      <select
        aria-label="Chart alert condition"
        value={kind}
        onChange={(e) => {
          setKind(e.target.value);
          setLevel(
            e.target.value === "Volume spike"
              ? 2
              : e.target.value === "RSI below"
                ? 30
                : 70,
          );
        }}
      >
        {[...conditions, ...(custom.schema?.alerts || [])].map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
      {(kind.startsWith("RSI") || kind === "Volume spike") && (
        <Numeric
          label={kind === "Volume spike" ? "RVOL ×" : "RSI 14"}
          step={0.1}
          min={0.1}
          max={100}
          value={level}
          onChange={setLevel}
        />
      )}
      <button
        className="cp-main"
        disabled={
          (!conditions.includes(kind) && !custom.enabled) ||
          !level ||
          (kind === "Opening range break" && !["1m", "5m", "15m"].includes(tf))
        }
        onClick={() =>
          save([
            ...rules,
            {
              id: uid(),
              kind,
              level,
              tf,
              privateStudy: !conditions.includes(kind),
            },
          ])
        }
      >
        Create alert · {tf}
      </button>
      {custom.schema?.alerts && (
        <small>
          Private alerts require the custom indicator to be enabled. They use
          the current settings and may change on a forming bar.
        </small>
      )}
      <h4>Chart rules</h4>
      {rules.map((r) => (
        <div key={r.id} className="cp-line">
          <span>
            {r.kind}{" "}
            {r.drawing
              ? drawings.find((d) => d.id === r.drawing)?.type
              : r.kind.startsWith("RSI") || r.kind === "Volume spike"
                ? r.level
                : ""}{" "}
            · {r.tf}
          </span>
          <Icon
            label="Delete rule"
            onClick={() => save(rules.filter((a) => a.id !== r.id))}
          >
            <Trash2 />
          </Icon>
        </div>
      ))}
      <small>
        EMA 9/20, RSI 14, 20-bar relative volume and 15-minute opening range use
        fixed periods.
      </small>
    </>
  );
}

function PrivateSettings({ custom, search, value, update }) {
  const schema = custom.schema;
  if (!schema) return null;
  if (schema.failed)
    return (
      <small>Private indicators unavailable. Reopen Studies to retry.</small>
    );
  if (
    !("Custom Indicators " + schema.name + " " + JSON.stringify(schema.groups))
      .toLowerCase()
      .includes(search.toLowerCase())
  )
    return null;
  const current = { ...schema.defaults, ...value };
  return (
    <section className="cp-study">
      <h4>Custom Indicators</h4>
      <Toggle
        label={schema.name}
        checked={value?.show}
        change={(show) => update({ ...value, show })}
      />
      <details>
        <summary>Private settings</summary>
        <small>
          Pivots appear on earlier candles after confirmation. Live signals can
          change until the bar closes. Volume breaks need reported volume.
        </small>
        {schema.groups.map(([name, fields]) => (
          <details key={name} className="cp-inset">
            <summary>{name}</summary>
            {Object.entries(fields).map(([key, label]) => {
              const change = (v) => update({ ...value, [key]: v });
              const v = current[key];
              if (schema.limits[key])
                return (
                  <Numeric
                    key={key}
                    label={label}
                    value={v}
                    min={schema.limits[key][0]}
                    max={schema.limits[key][1]}
                    onChange={change}
                  />
                );
              if (typeof schema.defaults[key] === "boolean")
                return (
                  <Toggle key={key} label={label} checked={v} change={change} />
                );
              return (
                <label key={key} className="cp-line">
                  {label}
                  <input
                    type="color"
                    value={v}
                    onChange={(e) => change(e.target.value)}
                  />
                </label>
              );
            })}
          </details>
        ))}
        <button onClick={() => update({ show: !!value?.show })}>
          Reset indicator settings
        </button>
      </details>
    </section>
  );
}
