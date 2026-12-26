# LifeNet | LifeFlow Network Lab

A synthetic multi-agent logistics simulation for the Intelligent Multi-Agent Systems course. One shared local Qwen model supports five hospitals, two blood banks and eight delivery bots. The visible agent IDs persist for a run. Every agent has a separate observation, standing policy and learning state.

## Start with the dashboard

For an immediate preview, open **LifeNet-Dashboard.html** in a browser. This self-contained build uses the local rules engine. It works offline and resets when reloaded. Export the snapshot to keep a result.

For the AI application use the project folder containing this README. The shortest route uses your existing Ubuntu host, n8n on port 5678 and an Ollama listener reachable from the n8n container.

1. Check that the **same Ollama listener n8n uses** has the instruct model. Your earlier setup had two listeners. On the Ubuntu host run the following command.

   ```bash
   curl -fsS http://172.17.0.1:11434/api/tags
   ```

   Look for `qwen3:4b-instruct`. If it is absent on that specific listener, install there with `OLLAMA_HOST=http://172.17.0.1:11434 ollama pull qwen3:4b-instruct`. If the address differs, see [workflow setup](workflows/README.md).

2. In [n8n](http://127.0.0.1:5678), create a blank workflow. Use the editor menu **Import from File**, select **workflows/portable/00-Dispatcher.json**, save and **Publish**. This one file embeds three complete sub-workflows. Leave your earlier test workflows alone. Only one dispatcher should own the production webhook.

3. From this folder, run the launcher with Python 3.11+ with venv and Node.js 20+ available. The first launch installs the Python dependencies into a project-local virtual environment.

   ```bash
   bash start.sh n8n
   ```

4. Open [the dashboard](http://127.0.0.1:8080). Select **Quiet**, **V2 · Adaptive MAS**, **New run**, then **Resume**. The first 15 simulated minutes include one model review per agent. A slower clock here is expected. Click a hospital, bank or bot to inspect its latest policy, explanation and memory. Each inspector is a snapshot. Reopen to refresh.

For a separate connection test run `node tests/check-n8n.mjs` after publishing. It runs one synthetic hour with 15 model calls through the webhook, prints each policy and checks for proactive behavior. It never writes to the dashboard's database. Run this while the live simulation is paused to avoid sharing the GPU.

### Other launch options

| Goal | Action |
| --- | --- |
| Show the native n8n AI Agent, Ollama Chat Model and Calculator nodes | Follow [the four-file setup](workflows/README.md). Run the same launcher after publishing the linked version. |
| Use the live dashboard and database without a model | `bash start.sh local` runs the deterministic reference policies with SQLite. |
| Use PostgreSQL with the existing n8n installation | `bash start.sh docker` on Linux with Docker Compose. This builds the app and runs a separate local PostgreSQL service on port 55432. It uses host networking for the dashboard so it can reach your existing n8n on loopback. Keep the generated .runtime/db-password with that Docker volume. |
| Use a different webhook or port | `N8N_WEBHOOK=http://127.0.0.1:5678/webhook/lifenet/advance PORT=8090 bash start.sh n8n` |
| Use your own PostgreSQL database | Set DATABASE_URL to a PostgreSQL connection string before starting. Use an empty project database. The application creates its own ln_ tables. |

The primary path uses SQLite in lifenet.sqlite3. One service process serializes writes. A restart restores the latest committed state paused. Changing between local and n8n engines starts a new run to avoid mixing results. A reset also creates a fresh run and clears learned values for repeatable comparisons. Previous run snapshots and audit events remain in the database. Closing a browser tab does not stop the live server. Use Pause before closing. Stop the launcher with Ctrl+C.

## Two short demonstrations

### A quiet network

1. Choose Quiet and V2. Use default settings and seed 31. Press New run, then Resume. Quiet suppresses automatic patient arrivals. H1 starts three A+ units below its target and H5 starts three O+ units below its target. The two banks announce spare supply.
2. Watch bots consider staging after ten idle minutes. The starting pickup estimates favor the banks. This prior is deliberately supplied for the demo. From minute 60 onward each bot updates estimates from recent calls and its own delivery experience.
3. At minutes 10–20 the hospitals review their deficits. Open **Requests** and select a refill to see the supplier and bot bids. Close the inspector to see the chosen route. In the default local run H1 receives stock at minute 33 and H5 at minute 35. Model choices can alter timings.
4. Inspect the bot estimates at minute 60. Inspect facility forecasts after minute 1440. Switch to Happy for low patient demand, or Normal for the standard arrival intensity. A hospital already at target will avoid needless orders.



### Reproduce the partial allocation from the earlier workflow

1. Select Quiet and V2, leave the starting cover at one hospital day, and set Base demand to 1.5 requests per hour. This setting controls starting stock on the next reset. Select **New run**. Inspect H1 to confirm three free A+ units.
2. While paused, select **Add request**. Choose Hospital A, A+, five units and 35 minutes. Press **Step** once. Inspect Hospital A. The allocation shows PARTIAL_LOCAL_AND_REQUEST, three local, two external. Remaining time is 34 after this first tick.
3. Step twice more. Open Requests and select the order to inspect the two-stage negotiation and route. Play until the delivery. Local units remain held until the whole order can be fulfilled.
4. For a missed outcome, reset and submit the same order with a one-minute deadline. A missed patient order is counted once. Expired inventory orders do not count as simulated deaths.



## How the agents work

Think of the three role workflows as reusable behavior and the 15 IDs as instances. When a review is due the dispatcher builds an observation for just that ID. It contains the agent's own estimates and relevant public information. There is no shared chat history. Only the matching role sees the observation. Each model choice has a direct effect on behavior.

| Role | Autonomous actions | Learned state and policy choice |
| --- | --- | --- |
| Hospital | Prioritizes local deadlines, holds partial stock, requests shortages, offers surplus, selects the earliest feasible bid, orders replenishment during calm periods | Daily group demand estimates change its target stock. BALANCED, PROTECT and SHARE change refill intervals, group priority and permission for bounded emergency aid. |
| Blood bank | Publishes availability before an order arrives, protects stock, packs competing requests and issues expiring offers | Daily estimates use nearby patient calls, weighted by catchment. BUFFER, BALANCED and RELEASE retain 50%, 25% or 0% of forecast for patients when considering replenishment. |
| Delivery bot | Bids on feasible jobs, may decline low utility, completes a job before rest and stages when idle | Hourly pickup estimates and personal delivery success by supplier affect staging. COVER, BALANCED and ECONOMY change travel penalties and refill incentives. |

The model chooses a standing policy on a staggered schedule, every 180 simulated minutes per agent by default. Event policies run every simulated minute, including during quiet periods. In V2 the workflow applies these policies to individual offers, bids, inventory and movements. IDs, quantities, deadline arithmetic and feasibility come from state. The model cannot invent stock or bind a different agent. Estimation is online and per run. It does not fine-tune Qwen. See [the implementation notes](DESIGN.md) for formulas, controls, tradeoffs and the API.

## Validation and comparison

- Run `node --test tests/core.test.mjs` to check the simulation and generated workflow code.
- Run `.venv/bin/python -m unittest tests.test_api` after the launcher has installed dependencies. It uses isolated memory storage. Set TEST_DATABASE_URL only for a dedicated test database.
- Run `node experiments/run.mjs` to regenerate the reference comparison. See [experiment notes and results](experiments/README.md). For a long connected run use `node experiments/run.mjs --n8n` with the dispatcher published. The connected run uses thousands of model calls, so try the one-hour check first.
- The supplied dashboard includes a paired V0 and V2 example in **Compare runs**. Export your own snapshots from the activity panel and load two JSON files to compare. Match seeds, demand settings, supply, initial stocks, time horizon and manual inputs.

The complete package includes source, workflow JSON, API, launch scripts, tests, example snapshots and CSV results. All orders and outcomes are synthetic. The application is for a local classroom simulation. Do not enter real patient information or use it for clinical decisions.
