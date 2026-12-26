# LifeFlow dashboard

This folder adapts the supplied LifeFlow frontend. The browser requests /api/state and posts /api/control to the same origin. Use the launcher in the parent directory to serve the dashboard. For a self-contained offline session, open the prebuilt LifeNet-Dashboard.html in the parent directory.

The original layout, Inter font, graph, icons and inspector have been retained. New controls cover scenarios, strategy modes, synthetic patient injection, agent memory, request traces and route selection. The two example JSON snapshots in sample are paired local V0 and V2 runs with seed 31.

The live application requires no frontend package installation. To regenerate the standalone HTML from the parent directory run `npm install` and `npm run demo`. The standalone wrapper in src/standalone.mjs handles requests in memory using the same local policies and resets when the tab reloads.
