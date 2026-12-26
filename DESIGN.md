# Implementation notes

## One agent per identity

A database record holds the current state of an agent. The role workflow and event policy supply its behavior. Each hospital can adopt a different sharing strategy. Each bank learns a different catchment forecast. Bots can differ in position, success history, reward and staging decisions even though they observe the same public delivery invitations. An agent's learned values and decisions survive a service restart within the same run.

An observation contains only the relevant agent's private state, its permitted messages and public signals. The dispatcher has the checkpoint to construct those views. The model receives one observation at a time. This is logical isolation in one trusted process. It is not a security boundary between mutually untrusted parties.

### One execution in n8n mode

1. FastAPI submits the current checkpoint and a requested number of minutes to the dispatcher. It serializes requests, including concurrent browser controls. An in-flight batch completes before the next control is applied.
2. **Build private observation** selects the agent due for a policy review. The first cycle reviews H1, B1, BOT-01, H5, B2, H2, H3, H4 and the remaining bots over consecutive ticks. Each uses its own offset within the review interval.
3. **Route by role** calls a reusable hospital, bank or bot workflow. A review returns an allowed choice, explanation, identity and tick. Identity and tick are bound from the observation. The retained-policy branch skips inference between reviews and during baselines.
4. **Validate and advance** applies that policy, runs event handlers for all active agents, and checks hard constraints at each minute. A batch stops before the next review. One dispatcher call uses at most one model review. No clinical time passes in response to a model timeout.
5. The service validates the returned run, version and clock. It commits the checkpoint, view, event stream and any user command receipt in one transaction. A failure pauses the timeline and retains the last valid world. The dashboard reads snapshots and submits controls.

The portable workflow runs schema-constrained Ollama HTTP calls. The linked option uses native AI Agent nodes. Both use the same event kernel. The local version substitutes deterministic standing-policy choices and runs that kernel in Node.js. The standalone HTML uses the local version in memory. Learning updates numerical estimates during each run. There is no model-weight training, unrestricted autonomous text execution or inter-run memory.

## Simulation mechanics

- One tick equals a minute. Stock expiry, daily supply and physical arrivals occur before local patient service. Auctions and proactive activity follow. A delivery at the exact deadline succeeds. A missed patient is counted once. Refill expiry is separate.
- Graph weights are kilometers. Paths use Dijkstra, deterministic ID ties, 30 km/h by default, whole minutes rounded up per edge, two minutes pickup and two minutes drop-off. Distances include empty travel. A bot carries one shipment. It finishes an accepted contract before mandatory rest. A repositioning bot stops at a node before resting. Default cost is 2 CU/km. The 100 CU cycle resets after 15 rest minutes. Lifetime totals persist.
- Inventory batches use first expiry first out. Exact group is the default. The optional group table follows the specification's abstract synthetic matrix. A local patient may consume reserve stock. Partial allocations stay reserved. The supplier holds batches until pickup, after which they travel as cargo. Local units are released on a miss. Delivery units become stock for a refill. Each group is reconciled every minute against initial supply, later releases, cargo, consumption and waste.
- At tick t a hospital seeks one supplier for the outstanding quantity. Banks and hospitals issue expiring offers. At t+1 the hospital circulates delivery invitations. At t+2 it awards the feasible pair with earliest complete arrival, then bank preference, cost and stable IDs. Stale or busy candidates fail validation. Unused offers are released. Conflicting requests retry. Auction messages are generated and handled inside the bounded protocol. They cannot be applied a second time through the public API.
- Banks prioritize patients. For at most 12 competing patient orders a bank searches subsets with tentative FEFO allocations, optimizing count, deadline sum, estimated arrival sum and IDs. Larger sets use earliest deadline, smaller quantity and ID. This is a local optimization. Optional substitution uses a fixed donor preference and does not search every donor assignment.
- Nonlocal hospital offers preserve the target reserve. V2 can issue one counter per supplier and request, releasing at most half the target in the absence of a known local same-group patient. The PROTECT plan declines this concession.
- In V2 each facility updates a daily forecast with 30% observed units and 70% previous estimate. Hospitals use the ceiling as target. Banks apportion first-round patient calls by inverse travel distance. They periodically advertise spare stock by group. Hospitals wait at least ten minutes after local demand, skip patient backlogs and network scarcity, and seek the positive target gap. Only one replenishment per hospital and group may be open.
- A bot bids for positive utility. Patient reward is 100. Refill reward is 25, 30 or 40 depending on policy. Subtract half projected cost, half duration and 5 for crossing the rest threshold. Realized reward is 1 per patient delivery and 0.3 per completed replenishment.
- Every 60 minutes, V2 bots update each pickup estimate using 30% unique request and supplier invitations and 70% prior. The synthetic initial estimate is 9 at each bank and zero elsewhere. A separate exponentially smoothed record of personal delivery success adds a small supplier preference. Score equals pickup estimate plus personal success minus distance penalty and twice nearby idle or approaching bot count. The distance weight is 0.4, 0.5 or 0.7. A gain of at least one within ten km is required after ten idle minutes. The bot reevaluates at each reached node.
- The model selects among the documented policies. It cannot change the matching rules, allocate more units than available or cancel a delivery. Negotiations, FEFO, movement, arithmetic and awards execute as role functions in the dispatcher's Code node. The same source is used for testing and exported by build.mjs.

## Interface and persistence

| Interface | Purpose |
| --- | --- |
| GET /api/state | Current snapshot and engine status |
| POST /api/control | start, pause, step, reset, settings, speed or inject |
| POST /v1/runs | Create a fresh run with supplied config overrides |
| GET /v1/runs/{id}/snapshot | Latest checkpoint view for the specified run |
| POST /v1/runs/{id}/control or /commands | Same controls with optional expected_version and globally unique command_id |
| GET /v1/runs/{id}/events?after=0 | Next 1,000 audit rows in sequence. Continue from the last seq. |
| WS /v1/runs/{id}/stream | Snapshot stream on changes, closing when the active run changes |
| POST /webhook/lifenet/advance on n8n | Trusted internal batch computation with world and command |

The dashboard uses same-origin polling. Reconnect reads the authoritative state. The map interpolates each current edge and may skip display frames at high speeds. The snapshot keeps the last 100 non-message events, recent orders plus all open orders, and the last 32 trace entries per order. The server retains the complete run event stream including message envelopes, policy choices, bid details and contract references. Messages have an ID unique inside the run. The app binds to loopback and has no end-user authentication.

Example synthetic request for a running local service, with g=2 representing A+ in the dashboard group order.

```bash
curl -fsS http://127.0.0.1:8080/api/control -H 'Content-Type: application/json' \
  -d '{"action":"inject","dest":"H1","g":2,"units":5,"minutes":35}'
```

The service uses SQLite by default or PostgreSQL through DATABASE_URL. It stores one serialized checkpoint and dashboard view per run with indexed event and command tables. This consolidates the logical entities from specification v0.1. The authoritative state contains batches, holds, commitments, active cargo and per-agent memory. Transport and arbitration helpers run within a single deterministic simulation invocation. The clock and durable storage stay in FastAPI. The API accepts simulation controls and synthetic events. Internal reservation and commit commands are intentionally confined to the simulation. No external caller can submit a raw inventory mutation.

## Scope

The fleet size is set at reset. Runtime spawning, split external orders, hardware, route failures, clinical integration and full reinforcement learning are outside this version. V0 provides the traditional centralized comparator. V1 here means the basic decentralized protocol in specification v0.1. Your teammates' separate centralized AI system can supply compatible snapshots to the comparison tab.
