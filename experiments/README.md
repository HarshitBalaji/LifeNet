# Paired simulation results

The included CSV files use deterministic local policy selection. They measure simulation behavior. They do not measure Qwen quality, GPU speed or an AI advantage. Each run generated patients through minute 10,080 and continued until pending orders and trips were resolved. Seeded patient and supply streams are independent from strategy choices. The trace column fingerprints these inputs and the runner checks equality across all three modes.

| Scenario | Patient orders per mode | V0 missed | V1 missed | V2 missed | V0 cost | V2 cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Happy | 387 | 10 | 13 | 7 | 9,638 | 9,016 |
| Normal | 1,257 | 20 | 35 | 4 | 31,066 | 32,836 |
| Local disaster | 1,276 | 18 | 43 | 5 | 31,644 | 33,236 |
| Network disaster | 1,449 | 27 | 47 | 16 | 35,048 | 35,818 |

Each row totals seeds 31, 83 and 151. These synthetic runs suggest a tradeoff. In Normal, V2 recorded 16 fewer missed deadlines than V0 and incurred 1,770 more cost units. Three seeds per scenario are illustrative. No general superiority is established.

## Trial settings

Five hospitals, two banks and eight bots share the supplied weighted network. The default base rate is 2.5 arrivals per network hour. Each hospital independently receives at most one automatic order per minute with probability proportional to the active rate. Quantities range from one to four. Deadlines are 20–90 minutes. Group weights in dashboard order are 36%, 6%, 29%, 5%, 14%, 2%, 7%, 1%. Exact matching is on. Hospitals start with about a day of normal supply. Banks start with four days and receive a mean of 75 units per day per bank, split by group with seeded variation of ±20% and integer rounding. The default expiry is 42 days.

- Happy uses 30% of base demand and the same two starting gaps as Quiet.
- Normal uses the base rate.
- Local disaster triples H1 arrivals for six hours beginning at minute 1,440.
- Network disaster multiplies all hospital arrivals by five over the same period.
- V0 assigns the earliest feasible idle bot centrally without the two auction ticks. V1 uses fixed reserves and two auction windows. V2 adds memory, adaptive plans, counteroffers and voluntary staging. All modes include the same physical constraints and optional replenishment.

## Files and reproduction

- runs.csv contains all 36 runs. Generated, fulfilled, deaths and pending cover patient orders. Deaths is a synthetic count of missed patient deadlines. Stockouts counts orders with an initial shortage. Time measures successful external patient latency. Mean and p95 include all successful patient orders, including local fulfillment. Idle, active and rest are total fleet minutes. Fairness uses Jain's index on lifetime bot costs. Empty cells indicate an undefined value. Wall time is machine dependent.
- differences.csv contains paired V2 minus V0 values. Negative deaths means fewer misses. Positive cost means higher operating cost.
- Run `node experiments/run.mjs` from the project root to regenerate both files and the dashboard's two comparison snapshots.
- Run `node experiments/run.mjs --n8n` to run a fresh connected matrix with the published dispatcher. It writes n8n-runs.csv and n8n-differences.csv separately. This can take hours. The full V2 matrix alone schedules roughly ten thousand model calls. No dashboard service is required for this runner. Check one hour first with `node tests/check-n8n.mjs`.
