# Scenario Goals

A scenario can define goals that turn it into a timed attempt.
Sandbox and scenarios without goals are played freely.

## Rules

An attempt succeeds as soon as both goals are met at the same time:

- **Completed trips**: vehicles that arrived at their assigned location.
  Vehicles of manual routes do not count.
- **Flow in the last minute**: the network
  [efficiency](./traffic-analytics.md#metrics) of the recent window.
  It counts after one complete minute, because the first vehicles always drive
  freely.

The time limit uses the simulation clock, so a pause costs no time.
Roads can be edited before the start, during a pause, and while traffic runs.
When the time limit passes first, the attempt fails.
The result stays on screen while the simulation continues.

An attempt counts only with the required traffic: the intensity of the scenario,
its default demand weights, and automatic traffic that keeps running.
The controls stay available, but another setting ends the attempt as not counted.
Before the start, the settings can still be changed back.

"Try again with these roads" restores the required settings and resets traffic.
"Restart scenario" also restores the original roads.

## North Village

The goals are 125 completed trips and at least 80% flow within five simulated
minutes at normal intensity.

Complete attempts in the browser compared profiles of the direct road between
`central-junction` and `employment-junction`:

| Direct road                 | Result          | Trips | Flow in the last minute |
| --------------------------- | --------------- | ----: | ----------------------: |
| Original one-way road       | Failed          |   110 |                     87% |
| Two lanes, both directions  | Failed          |   137 |                     62% |
| Four lanes, both directions | Reached at 4:29 |   125 |                     92% |

The original map completes too few trips. A shorter route alone is not enough if
it causes a queue.
The profiles were set in the scenario file before the start, not built with the
editor tools. Other solutions were not measured.

## Interface

The Goals window shows the result, both goals, and the time left.
It is docked at the right on desktop.
On a small screen, the flag button opens it, and a result opens it by itself.

## Definition

The optional `goals` object of a [scenario file](./map-files.md) has:

| Field               | Value                      |
| ------------------- | -------------------------- |
| `completedTrips`    | Integer from 1 to 10000    |
| `minimumEfficiency` | Above 0 and at most 1      |
| `timeLimitSeconds`  | Integer from 60 to 3600    |
| `trafficIntensity`  | `low`, `normal`, or `high` |

An exported scenario keeps its goals and uses the current demand weights as its
new default demand.

`scenarioGoals.ts` owns the rules, and `scenarioGoalStore.ts` evaluates them when
the statistics snapshot changes, at most once per second.

## Limitations

- There are no scores, ratings, saved results, or construction costs.
- Attempts are not exactly reproducible, because the time of road edits and frame
  timing influence traffic.
