import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { Buffer } from "node:buffer";

import { expect, test } from "@playwright/test";

const fixtureUrl = (view, extra = "") => `/e2e/fixture/index.html?view=${view}${extra}`;
const artifactDir = path.resolve("release-gate-artifacts");

test('an account restriction does not tell an already eligible plan to upgrade', async ({ page }) => {
  await page.goto(fixtureUrl('journal', '&plan=premium&denyJournal=1'));
  await expect(page.getByRole('heading', { name: 'Account access restricted', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Upgrade required', exact: true })).toHaveCount(0);
  await expect(page.getByText(/Contact the platform operator to request access/)).toBeVisible();
});

test('health panel distinguishes limited coverage, ready AI and private broker with recovery guidance', async ({ page }) => {
  await page.goto(fixtureUrl('health'));
  await expect(page.getByText('LIMITED', { exact: true })).toBeVisible();
  await expect(page.getByText('SCANNER DEGRADED', { exact: true })).toBeVisible();
  await expect(page.getByText(/29 verified symbols/)).toContainText('Check provider endpoint plan access.');
  await expect(page.getByText('AI READY', { exact: true })).toBeVisible();
  await expect(page.getByText('NEWS CACHED', { exact: true })).toBeVisible();
  await expect(page.getByText('BROKER PRIVATE', { exact: true })).toBeVisible();
  await expect(page.getByText('Token Persistence', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: path.join(artifactDir, 'health-panel.png'), fullPage: true });
  await page.getByRole('button', { name: 'Retry Broker + Health', exact: true }).click();
  await expect(page.locator('output')).toHaveText('Health refresh requested');
});

test("scanner pagination and export cover all 65 results and named presets do not overwrite",async({page})=>{
  await page.goto(fixtureUrl("scanner","&largeScanner=1"));
  const pagination=page.getByRole("navigation",{name:"scanner results pagination"});
  await expect(pagination).toContainText("1–30 of 65");
  await page.getByLabel("Scanner sort",{exact:true}).selectOption("symbol");
  await pagination.getByRole("button",{name:"Next"}).click();
  await expect(pagination).toContainText("31–60 of 65");
  await expect(page.getByRole("row",{name:/Select T030/})).toBeVisible();
  await pagination.getByRole("button",{name:"Next"}).click();
  await expect(pagination).toContainText("61–65 of 65");
  const pending=page.waitForEvent("download");await page.getByRole("button",{name:"Export all results",exact:true}).click();
  const stream=await (await pending).createReadStream();let csv="";for await(const chunk of stream)csv+=chunk;
  expect(csv.trim().split(/\r?\n/)).toHaveLength(66);expect(csv).toContain("T064");
  await page.getByLabel("Scanner preset name",{exact:true}).fill("Morning");
  await page.getByRole("button",{name:"Save Preset",exact:true}).click();
  await page.getByLabel("Scanner preset name",{exact:true}).fill("Afternoon");
  await page.getByRole("button",{name:"Save Preset",exact:true}).click();
  await expect(page.getByLabel("Scanner preset",{exact:true}).locator("option")).toHaveText(["Default Scan","Morning","Afternoon"]);
});

test("news preview does not open a tab and watchlist news contains articles",async({page,context})=>{
  await page.goto(fixtureUrl("news"));
  await page.getByRole("row",{name:/Select AAPL/}).first().getByRole("cell").first().click();
  await expect(page.getByRole("heading",{name:"Apple receives analyst upgrade before earnings",exact:true})).toBeVisible();
  expect(context.pages()).toHaveLength(1);
  const card=page.getByRole("heading",{name:"Watchlist News",exact:true}).locator("xpath=ancestor::section[1]");
  await expect(card.getByRole("columnheader",{name:"Headline",exact:true})).toBeVisible();
  await expect(card).toContainText("Nvidia extends AI infrastructure partnership");
});

test("watchlist shows matched fundamentals from the symbol details feed", async ({ page }) => {
  await page.route("**/api/watchlist/details?*", route => route.fulfill({
    json: { rows: [{ symbol: "AAPL", name: "Apple Inc.", averageVolume: 27_600_000, floatShares: 14_000_000_000, peRatio: 32.5, beta: 0.91 }] },
  }));
  await page.goto(fixtureUrl("watchlist", "&fundamentals=1"));
  const row = page.getByRole("row", { name: "Select AAPL", exact: true });
  for (const label of ["Beta", "Context"]) {
    await expect(page.getByRole("columnheader", { name: label, exact: true })).toHaveCount(0);
  }
  await expect(page.getByText("Beta", { exact: true })).toHaveCount(0);
  for (const value of ["Apple Inc.", "2.0x", "14.00B", "32.50"]) {
    await expect(row.getByText(value, { exact: true })).toBeVisible();
  }
});

test("pending float fills automatically and identifies the free source", async ({ page }) => {
  let ready = false;
  await page.route("**/api/watchlist/details?*", route => route.fulfill({
    json: { rows: [{ symbol: "AAPL", floatPending: !ready, ...(ready ? {
      floatShares: 12_340_000_000, floatSource: "Finviz",
      floatRetrievedAt: "2026-12-02T12:00:00Z",
    } : {}) }] },
  }));
  await page.goto(fixtureUrl("watchlist", "&fundamentals=1"));
  await expect(page.getByRole("heading", { name: "Watchlist", exact: true })).toBeVisible();
  ready = true;
  const row = page.getByRole("row", { name: "Select AAPL", exact: true });
  await expect(row.getByText("12.34B", { exact: true })).toBeVisible();
  await expect(row.getByText("12.34B", { exact: true })).toHaveAttribute("title", /Finviz.*Retrieved/);
});

const workspaces = {
  dashboard: "Account Equity",
  scanner: "Heuristic Ranking",
  "chart-analysis": "Chart Context",
  watchlist: "Watchlist Notes",
  news: "Selected Story",
  alerts: "Selected Alert",
  orders: "Order Summary",
  positions: "Position Activity",
  risk: "Risk Events",
  performance: "Export Reports",
  replay: "Replay Controls",
  journal: "Journal Records",
  settings: "Workspace Preferences",
};

function guardRuntime(page) {
  const failures = [];
  page.on("pageerror", (error) => failures.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") failures.push(`console: ${message.text()}`);
  });
  return failures;
}

async function guardReviewNetwork(page) {
  const attempts = [];
  await page.route("**/api/**", async route => {
    const request = route.request();
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())
      || /\/(submit|execute|cancel|flatten|close)(?:[/?]|$)/i.test(new URL(request.url()).pathname)) {
      attempts.push(`${request.method()} ${new URL(request.url()).pathname}`);
      return route.fulfill({ status: 409, json: { error: "Review-only test blocked a mutation" } });
    }
    return route.continue();
  });
  return attempts;
}

test.beforeAll(() => {
  fs.mkdirSync(artifactDir, { recursive: true });
});

test("fresh browser reaches the real authentication gate", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Secure workspace" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Sign in", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("tab", { name: "Create account", exact: true })).toBeVisible();
});

for (const [workspace, landmark] of Object.entries(workspaces)) {
  test(`${workspace} workspace renders without runtime failures`, async ({ page }) => {
    const failures = guardRuntime(page);
    await page.goto(fixtureUrl(workspace));

    await expect(page.getByTestId("release-workspace")).toHaveAttribute("data-workspace", workspace);
    await expect(page.getByText(landmark, { exact: false }).first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/Something went wrong|Unhandled exception|Application error/i);
    expect(failures).toEqual([]);
  });
}

test("charts render nonblank canvases at usable dimensions", async ({ page }) => {
  const failures = guardRuntime(page);
  await page.goto(fixtureUrl("chart-analysis"));
  const chart = page.getByTestId("release-chart");
  await expect(chart).toBeVisible();
  await expect.poll(async () => chart.locator("canvas").count()).toBeGreaterThan(0);

  const rendered = await chart.locator("canvas").first().evaluate((canvas) => ({
    width: canvas.width,
    height: canvas.height,
    imageLength: canvas.toDataURL("image/png").length,
  }));
  expect(rendered.width).toBeGreaterThan(300);
  expect(rendered.height).toBeGreaterThan(200);
  expect(rendered.imageLength).toBeGreaterThan(1_000);
  expect(failures).toEqual([]);
});

test("scanner, news, watchlist, and order views keep detail state aligned", async ({ page }) => {
  const failures = guardRuntime(page);

  await page.goto(fixtureUrl("scanner"));
  await page.getByRole("tab", { name: "Losers", exact: true }).click();
  await expect(page.getByRole("row", { name: /Select TSLA/ })).toBeVisible();

  await page.goto(fixtureUrl("news"));
  await page.getByRole("tab", { name: "Earnings", exact: true }).click();
  await expect(page.getByText("Apple receives analyst upgrade before earnings", { exact: false }).first()).toBeVisible();

  await page.goto(fixtureUrl("watchlist"));
  await page.getByPlaceholder("Search symbol...").fill("TSLA");
  await expect(page.getByText("TSLA", { exact: true }).first()).toBeVisible();

  await page.goto(fixtureUrl("orders"));
  await page.getByRole("tab", { name: "Working", exact: true }).click();
  await expect(page.getByText("SELL 5 TSLA", { exact: true })).toBeVisible();
  expect(failures).toEqual([]);
});

test("public trading shortcut remains review-only", async ({ page }) => {
  const attempts = await guardReviewNetwork(page);
  await page.goto(fixtureUrl("scanner"));
  await page.getByRole("button", { name: "Review Order", exact: true }).click();
  await expect(page.getByTestId("order-message")).toContainText("review prepared");
  await expect(page.getByTestId("order-message")).toContainText("review-only");
  await expect(page.getByRole("region", { name: "Action review preview" })).toContainText("BUY draft");
  expect(attempts).toEqual([]);
});

test("orders page shows review-only action feedback", async ({ page }) => {
  const attempts = await guardReviewNetwork(page);
  await page.goto(fixtureUrl("orders"));
  await page.getByRole("button", { name: "Buy", exact: true }).click();
  await expect(page.getByTestId("order-review-status")).toContainText("BUY review prepared");
  await expect(page.getByTestId("order-review-status")).toContainText("review-only");
  await page.getByRole("button", { name: "Sell", exact: true }).click();
  await expect(page.getByTestId("order-review-status")).toContainText("SELL review prepared");
  expect(attempts).toEqual([]);
});

test("settings reports the actual cloud workspace state", async ({ page }) => {
  await page.goto(fixtureUrl("settings"));
  await page.getByRole("tab", { name: "Data & Connections", exact: true }).click();
  await expect(page.getByText("Synced", { exact: true })).toBeVisible();
  await expect(page.getByText("Workspace up to date", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Load", exact: true })).toBeEnabled();
  const backupWidth = await page.getByRole("heading", { name: "Backup & Sync", exact: true }).evaluate((heading) => heading.closest("section")?.getBoundingClientRect().width || 0);
  expect(backupWidth).toBeGreaterThan(900);
});

test("trading preferences update real review defaults and shortcut state", async ({ page }) => {
  await page.goto(fixtureUrl("settings"));
  await page.getByRole("tab", { name: "Trading", exact: true }).click();

  await page.getByLabel("Default order type").selectOption("MARKET");
  await expect(page.getByTestId("order-message")).toContainText("MARKET");
  await page.getByLabel("Default time in force").selectOption("GTC");
  await expect(page.getByTestId("order-message")).toContainText("GTC");

  const hotkeys = page.getByRole("button", { name: "Toggle keyboard shortcuts" });
  await expect(hotkeys).toHaveAttribute("aria-pressed", "true");
  await hotkeys.click();
  await expect(hotkeys).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("order-message")).toContainText("disabled");
});

test("notification preferences control alert monitoring and catalyst emphasis", async ({ page }) => {
  await page.goto(fixtureUrl("alerts", "&alertsActive=0"));
  await expect(page.getByText("Monitoring paused", { exact: true })).toBeVisible();
  await expect(page.getByText("Saved rules remain intact", { exact: false })).toBeVisible();
  await expect(page.getByText("Queued", { exact: true }).first()).toBeVisible();

  await page.goto(fixtureUrl("news", "&newsHighlights=1"));
  await expect(page.getByText("Catalyst highlights on", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Catalyst highlight").first()).toBeVisible();

  const watchlistNews = page.getByRole("heading", { name: "Watchlist News", exact: true }).locator("xpath=ancestor::section[1]");
  await expect(watchlistNews.locator('[data-symbol="NVDA"] [role="cell"]').first()).toContainText("NVDA");
});

test("settings exports and explicitly confirms portable workspace restore", async ({ page }) => {
  await page.goto(fixtureUrl("settings"));
  await page.getByRole("tab", { name: "Data & Connections", exact: true }).click();

  await page.getByRole("button", { name: "Export Backup", exact: true }).click();
  await expect(page.getByTestId("order-message")).toContainText("Workspace backup exported");

  await page.getByLabel("Select workspace backup").setInputFiles({
    name: "sb-terminal-workspace.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ marker: "sb-terminal-workspace-backup", version: 1, payload: { selectedStock: 'AAPL', replayNotes: 'Fixture notes', themeMode: 'dark' } })),
  });
  await expect(page.getByText("Confirm restore to replace the current workspace", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Restore Selected", exact: true }).click();
  await expect(page.getByText("3 workspace fields restored", { exact: false })).toBeVisible();
});

test("performance and journal report controls are functional", async ({ page }) => {
  await page.goto(fixtureUrl("performance"));
  await page.getByRole("button", { name: "Daily Report", exact: true }).click();
  await expect(page.getByTestId("order-message")).toContainText("Daily report exported");
  await page.getByRole("button", { name: "Weekly Review", exact: true }).click();
  await expect(page.getByTestId("order-message")).toContainText("Weekly report exported");
  await page.getByRole("button", { name: "Trade Summary CSV", exact: true }).click();
  await expect(page.getByTestId("order-message")).toContainText("Trade summary exported");

  await page.goto(fixtureUrl("journal"));
  await expect(page.getByText("Recorded Net P&L", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Exports", exact: true }).click();
  await page.getByRole("button", { name: "Journal CSV", exact: true }).click();
  await expect(page.getByTestId("order-message")).toContainText("Journal CSV exported");
});

test("positions, risk, and journal secondary tabs expose real views", async ({ page }) => {
  const failures = guardRuntime(page);

  await page.goto(fixtureUrl("positions"));
  await page.getByRole("tab", { name: "Allocations", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "Gross weight %", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Closed Positions", exact: true }).click();
  await expect(page.getByText("No closed-position history", { exact: true })).toBeVisible();

  await page.goto(fixtureUrl("risk"));
  await page.getByRole("tab", { name: "Exposure", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "Portfolio Weight", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Stress Test", exact: true })).toHaveCount(0);

  await page.goto(fixtureUrl("journal"));
  await page.getByRole("tab", { name: "Exports", exact: true }).click();
  await expect(page.getByText("Journal & Performance Exports", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Daily Report", exact: true }).click();
  await expect(page.getByTestId("order-message")).toContainText("Daily report exported");

  expect(failures).toEqual([]);
});

test("workspace access follows the Free, Premium, and Admin policy matrix", async ({ page }) => {
  const readAccess = async (plan) => {
    await page.goto(fixtureUrl("dashboard", `&plan=${plan}`));
    return page.getByTestId("access-probe").locator("[data-workspace]").evaluateAll((nodes) => nodes.map((node) => node.dataset.workspace));
  };

  const free = await readAccess("free");
  expect(free).toContain("orders");
  expect(free).toContain("positions");
  expect(free).not.toContain("replay");
  expect(free).not.toContain("risk");

  const premium = await readAccess("premium");
  expect(premium).toContain("replay");
  expect(premium).toContain("journal");
  expect(premium).toContain("risk");
  expect(premium).toContain("performance");

  const admin = await readAccess("admin");
  expect(admin).toHaveLength(13);
});

test("stateful workspace controls mutate watchlist, alerts, journal, replay, and chart layout", async ({ page }) => {
  const failures = guardRuntime(page);

  await page.goto(fixtureUrl("watchlist"));
  await page.getByRole("button", { name: "Remove NVDA from watchlist", exact: true }).click();
  await expect(page.getByRole("button", { name: "Remove NVDA from watchlist", exact: true })).toHaveCount(0);

  await page.goto(fixtureUrl("alerts"));
  await page.getByRole("row", { name: /Select NVDA/i }).first().click();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("tab", { name: "Paused", exact: true }).click();
  await expect(page.getByText("Paused", { exact: true }).first()).toBeVisible();
  await page.getByRole("row", { name: /Select NVDA/i }).first().click();
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await page.getByRole("tab", { name: "Active Alerts", exact: true }).click();
  await expect(page.getByText("Active", { exact: true }).first()).toBeVisible();

  await page.goto(fixtureUrl("journal"));
  await page.getByLabel("Journal setup", { exact: true }).fill("Opening range breakout");
  await page.getByLabel("Journal review").fill("Held the planned stop and reviewed execution.");
  await page.getByRole("button", { name: "Save Record", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Opening range breakout", exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Delete journal entry NVDA", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Opening range breakout", exact: true })).toHaveCount(0);

  await page.goto(fixtureUrl("replay"));
  const progress = page.getByRole("progressbar", { name: "Replay progress", exact: true });
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
  await page.getByRole("button", { name: "Previous replay candle", exact: true }).click();
  await expect(progress).toHaveAttribute("aria-valuenow", "0");
  await page.getByRole("button", { name: "Advance replay five candles", exact: true }).click();
  await expect(progress).toHaveAttribute("aria-valuenow", "4");
  await page.getByRole("button", { name: "Jump to replay start", exact: true }).click();
  await expect(progress).toHaveAttribute("aria-valuenow", "0");
  await page.getByRole("button", { name: "Jump to replay end", exact: true }).click();
  await expect(progress).toHaveAttribute("aria-valuenow", "4");

  await page.goto(fixtureUrl("chart-analysis"));
  await page.getByRole("button", { name: "4 chart layout", exact: true }).click();
  await expect(page.getByTestId("order-message")).toContainText("4 chart trading desk layout selected");

  expect(failures).toEqual([]);
});

test("scanner filters, presets, and table keyboard selection remain functional", async ({ page }) => {
  const failures = guardRuntime(page);

  await page.goto(fixtureUrl("scanner"));
  await page.getByLabel("Filter scanner by symbol or company").fill("AAPL");
  await expect(page.getByRole("row", { name: /Select AAPL/i })).toBeVisible();
  await expect(page.getByRole("row", { name: /Select NVDA/i })).toHaveCount(0);

  await page.getByLabel("Minimum volume vs. average day").selectOption("1.50");
  await page.getByLabel("Risk filter").selectOption("controlled");
  await page.getByRole("button", { name: "Save Preset", exact: true }).click();
  await expect(page.getByTestId("order-message")).toContainText("Scanner preset saved");
  const savedPresetId = await page.getByLabel("Scanner preset", { exact: true }).inputValue();
  expect(savedPresetId).not.toBe("default");

  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.getByLabel("Filter scanner by symbol or company")).toHaveValue("");
  await page.getByRole("tab", { name: "Losers", exact: true }).click();
  const tslaRow = page.getByRole("row", { name: /Select TSLA/i });
  await tslaRow.focus();
  await tslaRow.press("Enter");
  await expect(page.getByText("TSLA", { exact: true }).first()).toBeVisible();

  await page.getByRole("button", { name: /Auto Refresh/i }).click();
  await expect(page.getByRole("button", { name: /Auto Refresh/i })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByLabel("Scanner preset", { exact: true })).toHaveValue("default");

  expect(failures).toEqual([]);
});

test("alert lifecycle and review-only order safety actions are operational", async ({ page }) => {
  const failures = guardRuntime(page);
  const attempts = await guardReviewNetwork(page);

  await page.goto(fixtureUrl("alerts"));
  await page.getByLabel("Alert trigger price").fill("225");
  await page.getByLabel("Alert direction").selectOption("below");
  await page.getByRole("button", { name: /Create/i }).click();
  await expect(page.getByTestId("order-message")).toContainText("Alert created for NVDA");
  await page.getByRole("tab", { name: "All Alerts", exact: true }).click();
  const createdAlert = page.getByRole("row", { name: "Select NVDA", exact: true }).filter({
    has: page.getByRole("cell", { name: "Price below $225.00", exact: true }),
  });
  await createdAlert.click();
  await page.getByLabel("Alert trigger price").fill("226");
  await page.getByRole("button", { name: "Update & Reactivate", exact: true }).click();
  await expect(page.getByText(/Below \$226\.00/i).first()).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(/Below \$226\.00/i)).toHaveCount(0);

  await page.goto(fixtureUrl("orders"));
  await page.getByRole("row", { name: /Select NVDA/i }).first().click();
  for (const [button, message] of [
    ["Cancel", "Cancel orders review"],
    ["Close", "Close positions review"],
    ["Flatten", "Flatten day review"],
  ]) {
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(page.getByTestId("order-review-status")).toContainText(message);
    await expect(page.getByTestId("order-review-status")).toContainText(/review-?only/i);
  }

  expect(attempts).toEqual([]);
  expect(failures).toEqual([]);
});

test("replay settings, speed, indicators, bookmarks, notes, and transport controls work", async ({ page }) => {
  const failures = guardRuntime(page);

  await page.goto(fixtureUrl("replay"));
  await page.getByRole("button", { name: "Replay Settings", exact: true }).click();
  await page.getByLabel("Default timeframe").selectOption("15m");
  await page.getByRole("button", { name: "5x", exact: true }).click();
  await expect(page.getByText("5x", { exact: true }).first()).toBeVisible();

  await page.getByRole("button", { name: "Indicators", exact: true }).click();
  await page.getByRole("button", { name: /VWAP/i }).click();
  await expect(page.getByRole("button", { name: /VWAP/i })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "+ Add", exact: true }).click();
  await expect(page.getByRole("button", { name: "NVDA step 2", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Delete replay bookmark NVDA step 2", exact: true }).click();
  await expect(page.getByRole("button", { name: "NVDA step 2", exact: true })).toHaveCount(0);

  await page.getByLabel("Replay session notes").fill("Reviewed the opening drive and risk discipline.");
  await page.getByRole("button", { name: "Start Replay", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause Replay", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pause Replay", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start Replay", exact: true })).toBeVisible();

  expect(failures).toEqual([]);
});

for (const viewport of [
  { width: 1366, height: 768 },
  { width: 1600, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`all workspaces remain within the page at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    for (const [workspace, landmark] of Object.entries(workspaces)) {
      await page.goto(fixtureUrl(workspace));
      await expect(page.getByText(landmark, { exact: false }).first()).toBeVisible();
      const dimensions = await page.evaluate(() => ({
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      expect(dimensions.scrollWidth, workspace).toBeLessThanOrEqual(dimensions.clientWidth + 2);
    }

    await page.goto(fixtureUrl("dashboard"));
    await page.screenshot({
      path: path.join(artifactDir, `dashboard-${viewport.width}x${viewport.height}.png`),
      fullPage: true,
    });
  });
}

test("every workspace renders in the complete light theme", async ({ page }) => {
  const failures = guardRuntime(page);
  for (const [workspace, landmark] of Object.entries(workspaces)) {
    await page.goto(fixtureUrl(workspace, "&theme=light"));
    await expect(page.getByText(landmark, { exact: false }).first()).toBeVisible();
    const textColor = await page.getByTestId("release-workspace").evaluate((node) => getComputedStyle(node).color);
    expect(textColor, workspace).toBe("rgb(17, 24, 39)");
  }
  expect(failures).toEqual([]);
});

test("tabs support arrow keys, controls retain focus, and reduced motion is honored", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(fixtureUrl("dashboard"));
  const gainers = page.getByRole("tab", { name: "Order Book", exact: true });
  await gainers.focus();
  await gainers.press("ArrowRight");
  const losers = page.getByRole("tab", { name: "Time & Sales", exact: true });
  await expect(losers).toHaveAttribute("aria-selected", "true");
  await expect(losers).toBeFocused();
  const accessibilityStyle = await losers.evaluate((node) => {
    const style = getComputedStyle(node);
    return { outlineStyle: style.outlineStyle, transitionDuration: style.transitionDuration };
  });
  expect(accessibilityStyle.outlineStyle).not.toBe("none");
  expect(Number.parseFloat(accessibilityStyle.transitionDuration)).toBeLessThanOrEqual(0.001);
});

test("backend health is public and protected routes fail closed", async ({ request }) => {
  const backendUrl = process.env.RELEASE_BACKEND_URL || `http://127.0.0.1:${process.env.RELEASE_BACKEND_PORT || 4012}`;
  const health = await request.get(`${backendUrl}/api/platform/health`);
  expect(health.status()).toBe(200);
  const healthBody = await health.json();
  expect(healthBody).toMatchObject({ backend: { status: "online" } });

  for (const route of ["/api/entitlements/me", "/api/watchlist", "/api/questrade/accounts", "/api/admin/issues"]) {
    const response = await request.get(`${backendUrl}${route}`);
    expect(response.status(), route).toBe(401);
  }
});
