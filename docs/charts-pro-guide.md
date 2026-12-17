# SB Charts Pro 2.0

Open **Dashboard** or **Charts**, then use the icons inside the chart at the upper right. On a narrow screen, the first two icons are Draw and Studies. On desktop, right-click the chart to open the same tools or reset the view.

## Mark a setup

1. Open **Draw** and choose a tool. Click or tap each requested point. Esc cancels an unfinished drawing.
2. Select a drawing to edit it. Drag the body to move it or use the handles to adjust individual points. Turn on the magnet to snap points to the nearest open, high, low or close. Save a style under **Drawing templates**.
3. Use **Layers** to find, hide or restore a drawing. Use the pencil and ruler on the left to open shortcuts. Undo and redo apply within the current chart session.
4. Drawings belong to the ticker in your signed-in workspace. Let cloud sync finish before switching devices. If you change intervals, the display uses the nearest available bar. Replay keeps its drawings separate and hides anchors beyond the visible history.

For a **Long** or **Short** setup, place entry, stop and target in that order. Check the whole-share size, exposure, risk, reward and R multiple. Size is limited by both risk per trade and maximum order value. The estimate uses the marked prices and excludes fees, gaps and slippage. **Paper review** prepares a limit draft. **Journal** writes a planning note. Neither action submits an order or creates a fill.

## Configure the chart

- **Studies** lets you search, enable, configure and save a group of indicators. Drag the divider above an oscillator to resize its pane. **Anchored VWAP** needs a starting candle.
- **Appearance** controls candle style, colors, scale, time shortcuts, sessions, levels and crosshair linking. To compare instruments, open a multi-chart layout and turn on **Link crosshairs**. Double-click the plot to reset its view.
- The countdown appears only while the latest intraday candle is in progress. Heikin-Ashi changes the displayed candle geometry. The tooltip, studies, alerts and trading workflow use the underlying bars.
- Eligible owner accounts can enable reported earnings and cash ex-dividend dates. Hover over E or D for details. Markers need matching chart dates and confirmed provider values. Event history covers up to 190 days and is disabled in replay.

## Understand coverage

VWAP weights each bar's typical price (high + low + close divided by three) by its reported volume. Session calculations reset on New York dates. A zero-volume bar adds no weight. Missing volume stops the calculation through the rest of that session. Anchored VWAP needs continuous volume from its anchor. VWAP bands use weighted standard deviation. Results depend on loaded history and may cover only one venue.

Volume profile assigns each visible bar's volume to its closing price bin. This estimates the distribution without individual trades. Relative volume compares the current bar with the preceding period's average bar volume. Opening range requires a complete window starting at 09:30 Eastern and an interval that divides that window. Prior-day and premarket levels use loaded bars. Ichimoku spans end at the last visible bar.

## Alerts

Use the bell, or select a supported drawing and choose **Alert on drawing**. Keep the matching symbol and interval open in a visible browser tab. The first eligible observation establishes a baseline. A subsequent crossing can produce an in-app notification. Rules use the latest observed bar close and can miss moves between samples. Each rule has a 30-second cooldown. Replay, simulated, cached, delayed and stale data are excluded. A gap longer than 30 seconds between eligible trades resets the baseline. Thinly traded symbols may rarely qualify. There is no background delivery after closing the terminal.
