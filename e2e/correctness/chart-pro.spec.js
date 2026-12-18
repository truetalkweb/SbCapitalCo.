import { test, expect } from "@playwright/test";
import { tools, countFor } from "../../src/chartPro/model.js";
const base = Date.parse("2026-12-16T14:30:00Z") / 1000;
async function start(page, small = false) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/submit|execute|place-order/.test(r.url())) errors.push("order");
  });
  await page.setViewportSize(
    small ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  );
  await page.route("http://127.0.0.1:4999/**", (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.includes("candles"))
      return route.fulfill({ json: { quotes: [] } });
    const symbol = url.pathname.split("/").at(-1),
      tf = url.searchParams.get("timeframe");
    return route.fulfill({
      json: {
        symbol,
        timeframe: tf,
        source: "Recorded provider",
        quality: "historical",
        candles: Array.from({ length: 2000 }, (_, i) => {
          const v = 108 + Math.sin(i / 13) * 1.2 + Math.sin(i / 3) * 0.3;
          return {
            time: base + (i - 1800) * 60,
            open: v,
            close: v + Math.cos(i) * 0.2,
            high: v + 0.23,
            low: v - 0.24,
            volume: 4000 + Math.round(1400 * Math.cos(i)),
          };
        }),
      },
    });
  });
  await page.goto("/e2e/correctness/?studio");
  await page.getByLabel("Replay", { exact: true }).uncheck();
  const plot = page.locator('[data-chart-panel="main"] .cp-plot');
  await expect(plot).toBeVisible();
  return {
    errors,
    plot,
    root: page.locator('[data-chart-panel="main"] .cp-root'),
  };
}
const btn = (root, name) => root.getByRole("button", { name, exact: true });
async function draw(page, root, plot, tool) {
  await btn(root, "Chart Pro Draw").click();
  await btn(root.locator(".cp-pop"), tool).click();
  const box = await plot.boundingBox();
  const clicks = [
    [0.24, 0.42],
    [0.47, 0.59],
    [0.55, 0.21],
  ];
  for (const [x, y] of clicks.slice(0, countFor(tool)))
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  await expect(root.locator('[data-tool="' + tool + '"]')).toHaveCount(1);
}
test("drawing kit creates, inspects and deletes each shape on 2000 bars", async ({
  page,
}) => {
  test.setTimeout(90000);
  const { errors, root, plot } = await start(page);
  for (const tool of tools) {
    await draw(page, root, plot, tool);
    await btn(root, "Delete drawing").click();
    await expect(root.locator(".cp-shape")).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});
test("drawing anchors persist, resize, lock, undo, restore and remain isolated", async ({
  page,
}, info) => {
  const { errors, root, plot } = await start(page);
  await draw(page, root, plot, "Trend line");
  const line = root.locator('[data-tool="Trend line"] line');
  const before = await line.getAttribute("y1");
  const handle = await root.locator('[data-handle="0"]').boundingBox();
  await page.mouse.move(handle.x + 5, handle.y + 5);
  await page.mouse.down();
  await page.mouse.move(handle.x + 24, handle.y + 43, { steps: 4 });
  await page.mouse.up();
  await expect(line).not.toHaveAttribute("y1", before);
  await btn(root, "Lock").click();
  await expect(btn(root, "Delete drawing")).toBeDisabled();
  await btn(root, "Unlock").click();
  await btn(root, "Duplicate").click();
  await expect(root.locator(".cp-shape")).toHaveCount(2);
  await btn(root, "Undo").click();
  await expect(root.locator(".cp-shape")).toHaveCount(1);
  await btn(root, "Redo").click();
  await expect(root.locator(".cp-shape")).toHaveCount(2);
  await btn(root, "Chart Pro Studies").click();
  await root.getByLabel("Enable RSI", { exact: true }).check();
  await root.getByLabel("Enable MACD", { exact: true }).check();
  await page.screenshot({ path: info.outputPath("desktop.png") });
  await btn(root, "Close chart panel").click();
  await page.getByLabel("Chart count").selectOption("2");
  await expect(
    page.locator('[data-chart-panel="secondary"] .cp-shape'),
  ).toHaveCount(0);
  await page.reload();
  await page.getByLabel("Replay", { exact: true }).uncheck();
  await expect(root.locator(".cp-shape")).toHaveCount(2);
  await page.getByRole("button", { name: "Theme", exact: true }).click();
  await expect(root.locator(".cp-shape")).toHaveCount(2);
  expect(errors).toEqual([]);
});
test("risk drawing, alerts, journal and paper draft remain separate from execution", async ({
  page,
}, info) => {
  const { errors, root, plot } = await start(page);
  await draw(page, root, plot, "Long");
  await expect(root.getByText(/shares ·/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("risk.png") });
  await btn(root, "Journal").click();
  await expect(page.getByTestId("plan-outcome")).toContainText("journal AAPL");
  await btn(root, "Paper review").click();
  await expect(page.getByTestId("plan-outcome")).toContainText(
    "draft AAPL BUY",
  );
  await btn(root, "Close chart panel").click();
  await draw(page, root, plot, "Supply");
  await btn(root, "Alert on drawing").click();
  await expect(root.getByText(/Zone entry/)).toBeVisible();
  await root.getByLabel("Chart alert condition").selectOption("RSI above");
  await btn(root, "Create alert · 1m").click();
  await expect(root.getByText("RSI above 70 · 1m")).toBeVisible();
  await page.getByLabel("Replay", { exact: true }).check();
  await expect(btn(root, "Chart Pro Alerts")).toHaveCount(0);
  await expect(root.locator(".cp-shape")).toHaveCount(0);
  await page.getByLabel("Replay", { exact: true }).uncheck();
  await expect(root.locator(".cp-shape")).toHaveCount(2);
  expect(errors).toEqual([]);
});
test("mobile appearance, modes, custom presets and study panes", async ({
  page,
}, info) => {
  const { root, errors } = await start(page, true);
  await btn(root, "Chart Pro Appearance").click();
  for (const mode of ["Hollow", "Line", "Area", "Heikin-Ashi", "Candles"])
    await root.getByLabel("Style", { exact: true }).selectOption(mode);
  for (const mode of ["Percent", "Log", "Linear"])
    await root.getByLabel("Price scale").selectOption(mode);
  await root.getByLabel("Sessions and market boundaries").check();
  await btn(root, "Chart Pro Studies").click();
  await root.getByLabel("Enable RSI", { exact: true }).check();
  await root.getByLabel("Enable MACD", { exact: true }).check();
  await root.locator("summary").first().click();
  await root.getByLabel("Preset name").fill("Momentum");
  await btn(root, "Save").click();
  await root.getByLabel("Enable RSI", { exact: true }).uncheck();
  await btn(root, "Momentum").click();
  await expect(root.getByLabel("Enable RSI", { exact: true })).toBeChecked();
  await btn(root, "Close chart panel").click();
  await page.screenshot({ path: info.outputPath("mobile.png") });
  expect(errors).toEqual([]);
});

test("dashboard saves a plan to cloud workspace, reloads levels and stages a paper draft", async ({
  page,
}, info) => {
  const { setupApp, initialWorkspace } = await import(
    "../support/appHarness.js"
  );
  await page.setViewportSize({ width: 1800, height: 1070 });
  const evidence = await setupApp(page, {
    ...initialWorkspace,
    activeWorkspace: "dashboard",
    layoutMode: "1",
  });
  const root = page.locator(".ws-live-chart .cp-root");
  const plot = root.locator(".cp-plot");
  await expect(plot).toBeVisible();
  await draw(page, root, plot, "Long");
  await btn(root, "Journal").click();
  await expect
    .poll(() => evidence.workspace().journalEntries?.[0]?.recordType)
    .toBe("note");
  await expect
    .poll(() => evidence.workspace().chartPro?.books?.AAPL?.items?.[0]?.type)
    .toBe("Long");
  await page.screenshot({ path: info.outputPath("dashboard.png") });
  await btn(root, "Paper review").click();
  const ticket = page.getByLabel("Paper trade ticket", { exact: true });
  await expect(ticket.getByLabel("Paper order type")).toHaveValue("LIMIT");
  const draft = evidence.workspace().chartPro.books.AAPL.items[0];
  await expect(ticket.getByLabel("Limit price")).toHaveValue(
    String(draft.points[0].p),
  );
  await page.reload();
  await expect(root.locator('[data-tool="Long"]')).toHaveCount(1);
  expect(evidence.errors).toEqual([]);
  expect(evidence.blocked).toEqual([]);
});

test("linked crosshairs follow a second ticker and zoom keeps anchors attached", async ({
  page,
}) => {
  const { root, plot, errors } = await start(page);
  await page.getByLabel("Chart count").selectOption("2");
  const other = page.locator('[data-chart-panel="secondary"]');
  await expect(other.locator(".cp-plot")).toBeVisible();
  await btn(root, "Chart Pro Appearance").click();
  await root.getByLabel("Link crosshairs").check();
  await btn(root, "Close chart panel").click();
  const box = await plot.boundingBox();
  await page.mouse.move(box.x + box.width * 0.48, box.y + box.height * 0.5);
  await expect(other.locator("[data-chart-canvas]")).toHaveAttribute(
    "data-linked-time",
    /^[0-9]{10}$/,
  );
  await btn(root, "Drawing toolbar").click();
  await btn(root, "OHLC magnet").click();
  await draw(page, root, plot, "Trend line");
  await btn(root, "Close chart panel").click();
  const line = root.locator(".cp-shape line").first();
  const prev = await line.getAttribute("x1");
  await page.mouse.move(box.x + box.width * 0.64, box.y + box.height * 0.55);
  await page.mouse.wheel(0, -110);
  await expect(line).not.toHaveAttribute("x1", prev);
  await page.mouse.click(box.x + box.width * 0.64, box.y + box.height * 0.55, {
    button: "right",
  });
  await btn(root, "Reset view").click();
  await expect(line).toBeAttached();
  expect(errors).toEqual([]);
});

for (const custom of [false, true])
  test(
    (custom ? "private event · " : "") +
      "fresh trade crosses a saved level and is reported once",
    async ({ page }) => {
      let calls = 0;
      await page.addInitScript(
        (custom) =>
          localStorage.setItem(
            "qa-pro",
            JSON.stringify({
              settings: { studies: { custom: { show: custom } } },
              books: {
                AAPL: {
                  items: [
                    {
                      type: "Horizontal",
                      id: "level",
                      points: [{ t: 1, p: 105 }],
                    },
                  ],
                  rules: [
                    {
                      kind: custom ? "Owner event" : "Line cross",
                      privateStudy: custom,
                      drawing: "level",
                      tf: "1m",
                      id: "alert-one",
                    },
                  ],
                },
              },
            }),
          ),
        custom,
      );
      await page.route("http://127.0.0.1:4999/**", (route) => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith("/private/study"))
          return route.fulfill({
            json:
              route.request().method() === "GET"
                ? { name: "Owner overlay", groups: [], alerts: ["Owner event"] }
                : {
                    boxes: [],
                    lines: [],
                    labels: [],
                    events: calls > 1 ? ["Owner event"] : [],
                  },
          });
        if (!url.pathname.includes("candles"))
          return route.fulfill({ json: { quotes: [] } });
        const now = Date.now(),
          time = Math.floor(now / 60000) * 60;
        calls++;
        return route.fulfill({
          json: {
            symbol: "AAPL",
            timeframe: "1m",
            source: "Recorded trades",
            salesEnabled: true,
            updatedAt: String(now),
            tradeAt: new Date(now).toISOString(),
            candles: [
              {
                time: time - 60,
                open: 104,
                low: 102,
                high: 107,
                close: 104,
                volume: 2,
              },
              {
                time,
                open: 104,
                low: 103,
                high: 107,
                close: calls === 1 ? 104 : 106,
                volume: 3,
              },
            ],
          },
        });
      });
      await page.goto(
        "/e2e/correctness/?studio" + (custom ? "&ownerChart" : ""),
      );
      await page.getByLabel("Replay", { exact: true }).uncheck();
      await expect(page.locator(".cp-notice")).toContainText(
        custom ? "Owner event" : "Line cross",
        {
          timeout: 15000,
        },
      );
      await expect(page.locator(".cp-notice")).toHaveCount(0, {
        timeout: 8000,
      });
      expect(calls).toBeGreaterThan(1);
    },
  );

test("private studies require owner access, restore settings and send only the replay prefix", async ({
  page,
}) => {
  const { root, errors } = await start(page);
  await btn(root, "Chart Pro Studies").click();
  await expect(root.getByText("Custom Indicators")).toHaveCount(0);
  const requests = [];
  const schema = {
    name: "Owner overlay",
    groups: [["General", { length: "Length" }]],
    defaults: { length: 5 },
    limits: { length: [1, 20] },
    alerts: ["Owner event"],
  };
  await page.route("**/api/private/study", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: schema });
    const { bars, settings } = route.request().postDataJSON();
    requests.push({ count: bars.length, settings });
    return route.fulfill({
      json: {
        labels: [],
        lines: [],
        events: [],
        volumeAvailable: true,
        boxes: [
          {
            start: bars.length - 15,
            top: 108,
            bot: 107.8,
            color: "#00e5ff",
            opacity: 0.4,
            text: "Overlay",
          },
        ],
      },
    });
  });
  await page.goto("/e2e/correctness/?studio&ownerChart");
  await page.getByLabel("Replay", { exact: true }).uncheck();
  await btn(root, "Chart Pro Studies").click();
  await root.getByLabel(schema.name).check();
  await expect(root.locator("[data-private-layer]")).toBeAttached();
  await root.getByText("Private settings").click();
  await root.getByText("General", { exact: true }).click();
  await root.getByLabel("Length", { exact: true }).fill("8");
  await expect.poll(() => requests.at(-1)?.settings.length).toBe(8);
  expect(requests.at(-1).count).toBe(2000);
  await btn(root, "Chart Pro Alerts").click();
  await root.getByLabel("Chart alert condition").selectOption("Owner event");
  await btn(root, "Create alert · 1m").click();
  await expect(root.getByText("Owner event · 1m")).toBeVisible();
  await page.reload();
  await expect.poll(() => requests.at(-1)?.count).toBe(1);
  expect(requests.at(-1).settings.length).toBe(8);
  await page.getByRole("button", { name: "Step", exact: true }).click();
  await expect.poll(() => requests.at(-1)?.count).toBe(2);
  await expect(root.locator(".cp-notice")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("private side toggle keeps overlay mounted during a delayed rolling refresh", async ({
  page,
}) => {
  const { root, errors } = await start(page);
  const toggle = btn(root, "Private indicator");
  await expect(toggle).toHaveCount(0);
  let n = 0,
    hold = false,
    release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/questrade/candles/**", (route) => {
    const t = base + 60 * n++;
    return route.fulfill({
      json: {
        symbol: "AAPL",
        timeframe: "1m",
        source: "Recorded trades",
        salesEnabled: true,
        updatedAt: String(n),
        candles: Array.from({ length: 50 }, (_, i) => ({
          time: t + 60 * i,
          open: 101,
          high: 102,
          low: 99,
          close: 100,
          volume: 500,
        })),
      },
    });
  });
  await page.route("**/api/private/study", async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { name: "Test", groups: [], alerts: [] } });
    if (hold) {
      hold = "waiting";
      await pending;
    }
    return route.fulfill({
      json: {
        events: [],
        labels: [],
        lines: [],
        boxes: [
          {
            start: 22,
            top: 101,
            bot: 100,
            text: "Overlay",
            color: "#00e5ff",
            opacity: 0.4,
          },
        ],
      },
    });
  });
  await page.goto("/e2e/correctness/?studio&ownerChart");
  await page.getByLabel("Replay", { exact: true }).uncheck();
  await toggle.click();
  const layer = root.locator("[data-private-layer]");
  await expect(layer).toBeAttached();
  hold = true;
  await expect.poll(() => hold, { timeout: 12000 }).toBe("waiting");
  await expect(layer).toBeAttached();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  release();
  await toggle.click();
  await expect(layer).toHaveCount(0);
  await toggle.click();
  await expect(layer).toBeAttached();
  expect(errors).toEqual([]);
});
