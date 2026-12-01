# Automatic Traffic Signal Audit

## Status

This audit is incomplete.
The recorded checks do not establish complete safety or browser acceptance.
The manual phase editor remains hidden.
No regulatory compliance is claimed.

## References

- [MUTCD 11th Edition with Revision 1, Part 4](https://mutcd.fhwa.dot.gov/pdfs/11th_Editionr1/part4r1.pdf).
- [Traffic Signal Timing Manual, Chapter 4](https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter4.htm).
- [Traffic Signal Timing Manual, Chapter 6](https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter6.htm).

The Timing Manual pages identify that publication as archived.
FHWA describes protected-only left turns as requiring a green arrow.
The current MUTCD describes a green arrow as permitting only the indicated
movement and a yellow arrow as warning that the related movement is ending.
Chapter 6 discusses coordination, including cycle length and offsets.
The game does not implement coordinated signals.
These references do not make the game timing defaults engineering guidance.

## Baseline symmetric crossing

The deterministic fixture in `src/traffic/signals/trafficSignalAudit.test.ts`
uses four two-lane roads with 12 effective connections.
It has four incoming lanes, four outgoing lanes, 12 validated trajectories and
no unresolved movements.
The conflict graph contains 16 crossing, 12 merging and two shared-space pairs.
Approach names below identify where vehicles enter the junction.
The program is unchanged by the audit changes.

| Phase | Incoming approach and permitted movements | Green | Yellow | All-red |
| ----- | ----------------------------------------- | ----- | ------ | ------- |
| 1     | North and south: straight, right          | 18 s  | 3 s    | 1 s     |
| 2     | West and east: straight, right            | 18 s  | 3 s    | 1 s     |
| 3     | North: left                               | 18 s  | 3 s    | 1 s     |
| 4     | West: left                                | 18 s  | 3 s    | 1 s     |
| 5     | South: left                               | 18 s  | 3 s    | 1 s     |
| 6     | East: left                                | 18 s  | 3 s    | 1 s     |

The cycle is 132 seconds.
Perpendicular through movements have crossing conflicts.
The four left-turn movements have pairwise crossing or shared-space conflicts.
For example, the east and west left turns have a shared-space conflict and
their sampled vehicle bodies overlap along both trajectories.
This is evidence for preserving that conflict, not a proof that every conflict
in the graph is correct.

## Checks and findings

- The audit test covers two-lane, four-lane, T-junction, one-way, angled,
  lane-restricted and short-link fixtures.
- Those tests check controller validation, movement coverage, placement
  ownership and runtime-to-presentation indications over three cycles.
- A separate simulation test checks a blocked receiving lane and subsequent
  departure when it clears.
- A paused simulation previously advanced its signal by one fixed step on each
  call to `advance`.
  A regression test reproduces this and the simulation now returns while paused.
- Signal arrows previously had the same color as the circular lens behind them.
  The directional arrow is now shown against a dark background.
  Readability at normal camera distances still needs visual acceptance.
- An existing running simulation now advances signals without active vehicles.
  The scene still creates the simulation only after traffic starts or vehicles
  are spawned, so installed signals do not cycle before that point.
- The supplied screenshot alone does not establish whether the waiting left
  turn faced a green indication or was blocked by the receiving lane.

## Browser evidence and outstanding work

An application instance already listening on port 5173 was opened in a browser
with the symmetric crossing imported through the network JSON interface and
automatic traffic enabled.
The audit's own development server selected port 5176 instead, so the browser
instance cannot be accepted as evidence for the current working tree.
Cars and queues were observed, but this was not a controlled throughput or
collision measurement.
Three complete cycles, all route types, and the T-junction and four-lane
browser scenarios have not been verified.
Throughput and the number of vehicles blocked after multiple cycles were not
measured.
The browser evidence does not establish runtime-to-rendered agreement for each
visible signal head.

The conflict graph needs a complete pair-by-pair geometric audit.
Shared-lane queues, signal lifecycle operations, stop-line overrides, genuine
deadlock detection, speed behavior and active-vehicle reconciliation need the
remaining requested acceptance checks.
