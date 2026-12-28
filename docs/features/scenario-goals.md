# Scenario Goals

A scenario can define goals that give the player a direction.
Goals do not limit play: there is no time limit, no failure, and no required
traffic setting.

## Rules

The goals are reached as soon as both are met at the same time:

- **Completed trips**: vehicles that arrived at their assigned location.
  Vehicles of manual routes do not count.
- **Flow in the last minute**: the network
  [efficiency](./traffic-analytics.md#metrics) of the recent window.
  It counts after one complete minute, because the first vehicles always drive
  freely.

Roads, traffic intensity, and demand can change at any time without losing
progress.
After the goals are reached, the simulation continues and the window keeps
showing the current values.
Reached goals stay reached until the scenario is restarted or left.

A traffic reset clears the completed trips, because it removes all vehicles, but
not reached goals.
"Restart scenario" starts from the original roads and clears both.

## North Village

The goals are 125 completed trips and at least 80% flow.

In one browser run at normal intensity, the unchanged roads reached them after
5:33 of simulation time with 90% flow.
The goals therefore do not require road improvements.

## Pine Creek

The goals are 150 completed trips and at least 85% flow.
In three simulated runs of eight minutes at normal intensity, the unchanged roads
reached 150 trips, but the flow then stayed between 60% and 82%.
The goals therefore normally require road improvements.

## Interface

The Goals window shows both goals and the simulation time, which is only
informative.
It is docked at the right on desktop.
On a small screen, the flag button opens it, and it opens by itself when the
goals are reached.

## Definition

The optional `goals` object of a [scenario file](./map-files.md) has:

| Field               | Value                   |
| ------------------- | ----------------------- |
| `completedTrips`    | Integer from 1 to 10000 |
| `minimumEfficiency` | Above 0 and at most 1   |

The first version of the goals also had `timeLimitSeconds` and
`trafficIntensity`.
Files with these fields still open, and the fields are ignored.

An exported scenario keeps its goals and uses the current demand weights as its
new default demand.

`scenarioGoals.ts` owns the rules, and `scenarioGoalStore.ts` evaluates them when
the statistics snapshot changes, at most once per second.

## Limitations

- There are no scores, ratings, saved results, or construction costs.
- Reached goals are kept in memory only.
