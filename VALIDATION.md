# Verification record

The default configuration used the supplied 7-node graph and 15 logical agents. This compact Ubuntu edition omits screenshots.

| Check | Observed result |
| --- | --- |
| Engine and workflow tests | 13 Node tests passed. They cover local decisions, partial allocation, supplier ranking, scarce inventory, competing bot awards, deadlines, safety stock, rest, learning, expiry, stale proposals, workflow parity and reproducibility. |
| API and persistence | The control and WebSocket suite passed against in-memory SQLite and a separate PostgreSQL test instance. The launcher installed the pinned dependencies and served /api/state. |
| Portable n8n | Imported, published and executed in n8n 2.49.6 with a local Ollama-compatible test responder and a temporary loopback URL. All 15 role reviews ran. |
| Native n8n | Three imported role workflows with a temporary local test credential and one linked dispatcher published and executed in n8n 2.49.6. A one-hour run returned 15 review decisions, two completed restocks and six repositioning trips. |
| End-to-end | The FastAPI client sent an injected patient order through both n8n dispatcher variants with the test responder. Each assigned a bot at tick 3 for arrival at tick 19. |
| Browser | Chromium covered play, pause, speed, step, scenario reset, both agent types of inspector, request trace and route clearing, manual injection, comparison and settings in the served app and offline build. Narrow-screen layout was checked at 390 pixels. |
| Reference experiments | 36 seven-day runs completed with matching external traces in each comparison block. A further 27 short stress configurations completed with no pending patient requests or failed inventory checks. |

The n8n tests used a fixed BALANCED response to test routing and state handling. They do not establish how the real Qwen model will respond on your machine. Run the provided n8n check to verify that connection. The optional Docker Compose launch was not run in this environment. No active credentials, deployment, database dump or clinical records are included.
