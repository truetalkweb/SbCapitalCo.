import { Suspense, lazy, useMemo, useRef, useState } from "react";
import {
  Camera,
  Maximize2,
  SlidersHorizontal,
  TrendingUp,
} from "lucide-react";
import ChartTickerInput from "./ChartTickerInput";
import LoadingPanel from "./LoadingPanel";
import {
  formatChartSourceStatus,
  formatQuoteSourceStatus,
} from "../utils/marketUtils";
import { CHART_INDICATOR_OPTIONS, normalizeIndicatorState } from "../indicators/chartIndicators";
import { parseNullableMarketNumber } from "../utils/marketNumbers.js";

const Chart = lazy(() => import("./Chart"));

export default function ChartPanel({
  title,
  symbol,
  setSymbol,
  editableSymbol = false,
  tf,
  timeZone,
  setTf,
  livePrice: quotePrice,
  quoteChange,
  secondary = false,
  chartStatus = "LOADING",
  onStatusChange,
  theme,
  isDark = true,
  allSymbols,
  viewportWidth,
  panelStyle,
  buttonStyle,
  timeframeButtonStyle,
  showIndicators,
  setShowIndicators,
  indicators,
  setIndicators,
  takeScreenshot,
  toggleFullscreen,
  chartAreaRef,
  initialLivePulse,
  replayMode,
  replayIndex,
  replayCandle,
  setMainReplayData,
  replayTrades,
  brokerApiUrl,
  advancedMode = false,
  premiumShell = false,
  embedded = false,
  workstation = false,
  hideToolbar = false,
  dense = false,
}) {
  const isPhoneChart = viewportWidth <= 700;
  const panelRef = useRef(null);
  const plotRef = useRef(null);
  const livePrice = replayMode && !secondary ? replayCandle?.close ?? null : quotePrice;
  const chartIndicators = useMemo(() => normalizeIndicatorState(indicators), [indicators]);
  const [showTrendTools, setShowTrendTools] = useState(false);
  const [trendTools, setTrendTools] = useState({ autoLevels: false });
  const cleanChartSymbol = String(symbol || "").trim().toUpperCase();
  const commitChartSymbol = (nextSymbol) => {
    const clean = String(nextSymbol || "").trim().toUpperCase();

    if (!/^[A-Z0-9][A-Z0-9./:-]{0,13}$/.test(clean)) return;
    if (clean === cleanChartSymbol) return;

    setSymbol?.(clean);
  };
  const liveQuoteMeta = allSymbols.find((item) => item.symbol === cleanChartSymbol);
  const quoteSourceLabel = replayMode && !secondary ? "REPLAY MARK" : formatQuoteSourceStatus(liveQuoteMeta);
  const chartSourceLabel = formatChartSourceStatus(chartStatus);
  const quoteStatusColor =
    !liveQuoteMeta || quoteSourceLabel.includes("PENDING") || quoteSourceLabel.includes("STALE")
      ? theme.amber
      : liveQuoteMeta?.delayed || quoteSourceLabel.includes("DELAYED")
        ? theme.amber
        : theme.green;
  const statusColor =
    chartStatus === "LIVE" || chartStatus === "QTRD"
      ? theme.green
      : chartStatus === "LOADING"
        ? theme.blue
        : theme.amber;
  const toolButtonStyle = {
    ...buttonStyle(false),
    height: dense ? "24px" : premiumShell ? "26px" : "28px",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: isPhoneChart ? 0 : "6px",
    padding: isPhoneChart ? "0" : dense ? "0 7px" : premiumShell ? "0 10px" : "0 9px",
    width: isPhoneChart ? "36px" : dense ? "78px" : premiumShell ? "104px" : "112px",
    background: theme.panel2,
    fontSize: "10px",
    flex: "0 0 auto",
  };
  const toolIconStyle = { flexShrink: 0, color: theme.faint || theme.muted };
  const toggleIndicator = (indicatorId) => {
    setIndicators?.((current) => {
      const next = normalizeIndicatorState(current);
      return {
        ...next,
        [indicatorId]: !next[indicatorId],
      };
    });
  };
  const toggleTrendTool = (toolId) => {
    setTrendTools((current) => ({
      ...current,
      [toolId]: !current[toolId],
    }));
  };
  const toggleTrendToolsMenu = () => {
    setShowIndicators?.(false);
    setShowTrendTools((value) => !value);
  };
  const toggleIndicatorsMenu = () => {
    setShowTrendTools(false);
    setShowIndicators?.((value) => !value);
  };
  const quoteChangeNumber = replayMode && !secondary
    ? replayCandle?.open > 0 ? (replayCandle.close - replayCandle.open) / replayCandle.open * 100 : null
    : parseNullableMarketNumber(quoteChange);
  const hasQuoteChange = quoteChangeNumber !== null;
  const quoteIsPositive = hasQuoteChange ? quoteChangeNumber >= 0 : !String(quoteChange || "").includes("-");
  const quoteChangeDisplay = hasQuoteChange
    ? `${quoteChangeNumber >= 0 ? "+" : ""}${quoteChangeNumber.toFixed(2)}%`
    : quoteChange;

  return (
    <div
      ref={panelRef}
      data-chart-symbol={cleanChartSymbol}
      data-chart-interval={tf}
      style={{
        ...panelStyle({
          padding: "0px",
          background: workstation ? theme.panel : isDark ? "#050b14" : "#ffffff",
        }),
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 0,
      }}
    >
      {!embedded && (
      <div
        style={{
          padding: isPhoneChart ? "10px" : dense ? "6px 8px" : premiumShell ? "9px 12px" : "10px 12px",
          marginBottom: "0px",
          background: workstation ? theme.panel : `linear-gradient(180deg, ${theme.panel2}, ${theme.panel})`,
          borderBottom: `1px solid ${theme.borderSoft || theme.border}`,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: isPhoneChart ? "stretch" : "center",
            gap: "8px",
            flexDirection: isPhoneChart ? "column" : "row",
            flexWrap: "wrap",
          }}
        >
          <div style={{ minWidth: 0, flex: isPhoneChart ? "0 0 auto" : dense ? "1 1 100%" : "1 1 260px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "88px 86px 74px", alignItems: "baseline", gap: "8px", minWidth: 0 }}>
              <span style={{ fontSize: "10px", color: theme.muted, fontWeight: 900, textTransform: "uppercase" }}>{title}</span>
              <span style={{ color: livePrice ? theme.text : theme.muted, fontSize: "11px", fontWeight: 900, fontVariantNumeric: "tabular-nums", textAlign: "right" }}>
                {livePrice ? `$${Number(livePrice).toFixed(2)}` : "QUOTE"}
              </span>
              <span style={{ color: quoteChange ? quoteIsPositive ? theme.green : theme.red : theme.muted, fontSize: "10px", fontWeight: 900, fontVariantNumeric: "tabular-nums", textAlign: "right" }}>
                {quoteChangeDisplay || "PENDING"}
              </span>
            </div>
            <div style={{ marginTop: dense ? "2px" : "4px", fontSize: dense ? "16px" : secondary ? "18px" : "22px", fontWeight: 950, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>
              {cleanChartSymbol}
            </div>
            <div style={{ display: dense ? "none" : "grid", gridTemplateColumns: "82px 82px", gap: "8px", marginTop: "4px" }}>
              <span
                style={{
                  color: statusColor,
                  fontWeight: 900,
                  fontSize: "9px",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {chartSourceLabel}
              </span>
              <span
                style={{
                  color: quoteStatusColor,
                  fontWeight: 900,
                  fontSize: "9px",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {quoteSourceLabel}
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              gap: "7px",
              alignItems: "center",
              flexWrap: "wrap",
              justifyContent: isPhoneChart ? "flex-start" : "flex-end",
              marginLeft: isPhoneChart ? 0 : "auto",
              minWidth: 0,
              width: isPhoneChart ? "100%" : "auto",
              flex: isPhoneChart ? "1 1 auto" : "0 0 auto",
            }}
          >
            {editableSymbol && typeof setSymbol === "function" && (
              <ChartTickerInput
                value={cleanChartSymbol}
                onCommit={commitChartSymbol}
                theme={theme}
                label={title}
                compact={dense}
              />
            )}

            <div
              style={{
                display: "flex",
                gap: "3px",
                flexWrap: "nowrap",
                justifyContent: isPhoneChart ? "flex-start" : "center",
                padding: "3px",
                background: theme.panel,
                border: `1px solid ${theme.borderSoft || theme.border}`,
                borderRadius: "8px",
                flex: "0 0 auto",
              }}
            >
              {["1m", "5m", "15m", "1H", "1D"].map((item) => (
                <button
                  key={item}
                  onClick={() => setTf(item)}
                  style={{
                    ...timeframeButtonStyle(tf === item),
                    padding: 0, fontSize: dense ? 11 : 12, lineHeight: 1,
                    height: dense ? "22px" : "24px",
                    width: dense ? "30px" : "38px",
                    border: `1px solid ${!workstation && tf === item ? "rgba(45,140,255,0.7)" : "transparent"}`,
                    background: tf === item ? workstation ? `${theme.green}18` : `linear-gradient(180deg, ${theme.blue}, #1765c6)` : "transparent",
                    color: tf === item && workstation ? theme.green : theme.text,
                    fontWeight: workstation ? 600 : 800,
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      )}

      {embedded && !hideToolbar && (
        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, padding: 6, borderBottom: `1px solid ${theme.border}`, minWidth: 0 }}>
          <ChartTickerInput value={cleanChartSymbol} onCommit={commitChartSymbol} theme={theme} label={title} compact />
          <select aria-label={`${title} interval`} value={tf} onChange={event => setTf?.(event.target.value)} style={{ height: 28, color: theme.text, background: theme.panel, border: `1px solid ${theme.border}`, borderRadius: 4 }}>
            {["1m", "5m", "15m", "1H", "1D"].map(interval => <option key={interval} value={interval}>{interval}</option>)}
          </select>
          <button type="button" aria-label={`${title} screenshot`} title="Screenshot" onClick={() => takeScreenshot?.(plotRef.current, cleanChartSymbol, tf)} style={{ ...toolButtonStyle, width: 28, padding: 0 }}><Camera size={14} /></button>
          <button type="button" aria-label={`${title} fullscreen`} title="Fullscreen" onClick={() => toggleFullscreen?.(panelRef.current)} style={{ ...toolButtonStyle, width: 28, padding: 0 }}><Maximize2 size={14} /></button>
        </div>
      )}
      {!embedded && (
        <div
          style={{
            display: "flex",
            gap: "4px",
            marginBottom: "0px",
            padding: dense ? "4px 8px" : premiumShell ? "6px 10px" : "7px 10px",
            flexWrap: dense ? "nowrap" : "wrap",
            position: "relative",
            background: theme.panel,
            borderBottom: `1px solid ${theme.borderSoft || theme.border}`,
            overflow: "visible",
            zIndex: 30,
          }}
        >
          <div style={{ position: "relative", flex: "0 0 auto" }}>
            <button
              style={{
                ...toolButtonStyle,
                background: showTrendTools || trendTools.autoLevels ? `linear-gradient(180deg, ${theme.blue}, #1765c6)` : toolButtonStyle.background,
                border: showTrendTools || trendTools.autoLevels ? "1px solid rgba(45,140,255,0.7)" : toolButtonStyle.border,
                color: showTrendTools || trendTools.autoLevels ? "#ffffff" : toolButtonStyle.color,
              }}
              onClick={toggleTrendToolsMenu}
              title="Trend Tools"
              aria-expanded={showTrendTools}
            >
              <TrendingUp size={14} style={{ ...toolIconStyle, color: showTrendTools || trendTools.autoLevels ? "#ffffff" : toolIconStyle.color }} />
              {!isPhoneChart && "Trend Tools"}
            </button>

            {showTrendTools && (
              <div
                style={{
                  position: "absolute",
                  top: "34px",
                  left: 0,
                  background: theme.panel2,
                  border: `1px solid ${theme.border}`,
                  borderRadius: "7px",
                  padding: "9px",
                  zIndex: 200,
                  width: "190px",
                  display: "grid",
                  gap: "7px",
                  boxShadow: "0 18px 36px rgba(0,0,0,0.42)",
                }}
              >
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    minHeight: "26px",
                    color: theme.text,
                    fontSize: "11px",
                    fontWeight: 850,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(trendTools.autoLevels)}
                    onChange={() => toggleTrendTool("autoLevels")}
                  />
                  <span
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "999px",
                      background: theme.blue,
                      boxShadow: `0 0 0 1px ${theme.borderSoft || theme.border}`,
                    }}
                  />
                  Auto Levels
                </label>
                <div
                  style={{
                    color: theme.muted,
                    fontSize: "10px",
                    lineHeight: 1.35,
                    paddingLeft: "24px",
                  }}
                >
                  Session high, session low, and previous close.
                </div>
              </div>
            )}
          </div>
          <div style={{ position: "relative", flex: "0 0 auto" }}>
            <button
              style={{
                ...toolButtonStyle,
                background: showIndicators ? `linear-gradient(180deg, ${theme.blue}, #1765c6)` : toolButtonStyle.background,
                border: showIndicators ? "1px solid rgba(45,140,255,0.7)" : toolButtonStyle.border,
                color: showIndicators ? "#ffffff" : toolButtonStyle.color,
              }}
              onClick={toggleIndicatorsMenu}
              title="Indicators"
              aria-expanded={showIndicators}
            >
              <SlidersHorizontal size={14} style={{ ...toolIconStyle, color: showIndicators ? "#ffffff" : toolIconStyle.color }} />
              {!isPhoneChart && "Indicators"}
            </button>

            {showIndicators && (
              <div
                style={{
                  position: "absolute",
                  top: "34px",
                  left: 0,
                  background: theme.panel2,
                  border: `1px solid ${theme.border}`,
                  borderRadius: "7px",
                  padding: "8px",
                  zIndex: 200,
                  width: "176px",
                  display: "grid",
                  gap: "6px",
                  boxShadow: "0 18px 36px rgba(0,0,0,0.42)",
                }}
              >
                {CHART_INDICATOR_OPTIONS.map((indicator) => (
                  <label
                    key={indicator.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      minHeight: "26px",
                      color: theme.text,
                      fontSize: "11px",
                      fontWeight: 850,
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(chartIndicators[indicator.id])}
                      onChange={() => toggleIndicator(indicator.id)}
                    />
                    <span
                      style={{
                        width: "8px",
                        height: "8px",
                        borderRadius: "999px",
                        background: indicator.color,
                        boxShadow: `0 0 0 1px ${theme.borderSoft || theme.border}`,
                      }}
                    />
                    {indicator.label}
                  </label>
                ))}
              </div>
            )}
          </div>
          {(advancedMode || premiumShell) && (
          <button style={toolButtonStyle} onClick={() => takeScreenshot?.(plotRef.current, cleanChartSymbol, tf)} title="Screenshot" aria-label={`${title} screenshot`}>
            <Camera size={14} style={toolIconStyle} />
            {!isPhoneChart && "Screenshot"}
          </button>
          )}
          <button style={toolButtonStyle} onClick={() => toggleFullscreen?.(panelRef.current)} title="Fullscreen" aria-label={`${title} fullscreen`}>
            <Maximize2 size={14} style={toolIconStyle} />
            {!isPhoneChart && "Fullscreen"}
          </button>
        </div>
      )}

      <div
        ref={element => {
          plotRef.current = element;
          if (!secondary && chartAreaRef) chartAreaRef.current = element;
        }}
        style={{
          flex: 1,
          minHeight: 0,
          height: "100%",
          background: isDark ? "#050b14" : "#ffffff",
        }}
      >
        <Suspense fallback={<LoadingPanel theme={theme} label="Loading chart" />}>
          <Chart
            symbol={cleanChartSymbol}
            timeframe={tf}
            onInterval={setTf}
            timeZone={timeZone}
            livePrice={livePrice ?? null}
            livePulse={
              allSymbols.find((item) => item.symbol === cleanChartSymbol)?.lastUpdated ||
              initialLivePulse
            }
            indicators={chartIndicators}
            onStatusChange={onStatusChange}
            replayMode={replayMode && !secondary}
            replayIndex={replayIndex}
            onReplayData={!secondary ? setMainReplayData : undefined}
            replayTrades={replayTrades}
            brokerApiUrl={brokerApiUrl}
            trendTools={trendTools}
            isDark={isDark}
            workstation={workstation}
          />
        </Suspense>
      </div>
    </div>
  );
}
