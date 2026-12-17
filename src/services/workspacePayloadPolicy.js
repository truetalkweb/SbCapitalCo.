export const MAX_WORKSPACE_BYTES = 2 * 1024 * 1024;

export const PERSISTED_WORKSPACE_FIELDS = Object.freeze([
  "selectedStock",
  "secondarySymbol",
  "liveStocks",
  "timeframe",
  "secondaryTimeframe",
  "layoutMode",
  "gridMode",
  "additionalCharts",
  "quantity",
  "orders",
  "orderAuditTrail",
  "positions",
  "paperLedger",
  "realizedPnL",
  "alerts",
  "syncCharts",
  "tradingMode",
  "maxOrderValue",
  "dailyLossLimit",
  "riskPerTrade",
  "marketRegion",
  "themeMode",
  "timeZone",
  "premiumPreferences",
  "chartIndicators",
  "chartPro",
  "scannerTab",
  "scannerPresets",
  "activeScannerPreset",
  "replayMode",
  "replaySpeed",
  "replayIndex",
  "replayTrades",
  "replayEquity",
  "replaySession",
  "replayBookmarks",
  "replayNotes",
  "journalEntries",
  "journalDraft",
  "activePreset",
  "activeWorkspace",
  "rightTab",
  "leftSectionsOpen",
  "selectedScannerStock",
]);

export function createWorkspacePayload(values = {}) {
  return PERSISTED_WORKSPACE_FIELDS.reduce((payload, field) => {
    // Per-rule feed diagnostics belong to the alert ledger. Their scan timestamps
    // must not cause full workspace saves while the user's rules are unchanged.
    payload[field] = field === "alerts" && Array.isArray(values[field])
      ? values[field].map(row => row && typeof row === "object" && !Array.isArray(row)
        ? Object.fromEntries(Object.entries(row).filter(([key]) => key !== "diagnostics"))
        : row)
      : values[field];
    return payload;
  }, {});
}

export function getWorkspacePayloadSize(payload) {
  try {
    return new TextEncoder().encode(JSON.stringify(payload)).byteLength;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

export function isValidWorkspacePayload(payload) {
  return Boolean(
    payload
    && typeof payload === "object"
    && !Array.isArray(payload)
    && getWorkspacePayloadSize(payload) <= MAX_WORKSPACE_BYTES
  );
}

export function serializeWatchlistForWorkspace(rows) {
  if (!Array.isArray(rows)) return [];

  const symbols = new Set();
  return rows.reduce((result, row) => {
    const symbol = String(row?.symbol || "").trim().toUpperCase();
    if (!symbol || symbols.has(symbol)) return result;
    symbols.add(symbol);
    result.push({ symbol });
    return result;
  }, []);
}
