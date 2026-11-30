# Traffic Deadlock Prevention and Diagnostics

## Scope

This change removes gridlock recovery by vehicle removal.

It preserves the existing lane-capacity, junction-priority, collision, and
legal rerouting systems.

No road geometry, lane graph, route finder, rendering, or player controls were
changed.

## Root Causes

The previous `findGridlockVictim` function selected a vehicle from a cyclic
waiting relation.

`VehicleSimulation.resolveGridlock` then deleted that vehicle after a
standstill threshold.

This made an unresolvable road design appear to recover by removing traffic.

The downstream-capacity system already prevented many of these cases.

`checkReceivingLane` evaluates vehicle dimensions, following gaps, occupancy,
and up to three consecutive short receiving lanes.

An empty intermediate lane shorter than a vehicle is not rejected solely
because of its length.
The capacity check continues to the next lane and rejects entry when that lane
does not have enough space.
This allows traffic through closely spaced junctions while retaining downstream
blocking checks.

The `JunctionCoordinator` also revokes unsafe grants and keeps receiving-lane
reservations exclusive.

The missing behavior was diagnostic visibility of an actual cycle and the
removal path violated the simulation principle.

## Architectural Decisions

The new deadlock analysis remains inside the vehicle simulation module.

It reuses `findLeader`, `checkReceivingLane`, physical collision blockers, and
`JunctionCoordinator.yieldsTo` to build direct vehicle dependencies.

The analysis runs once per second rather than every fixed step.

It considers only stopped running vehicles.

Tarjan strongly connected components identify a circular dependency.

A component becomes a reported deadlock only after vehicles have waited for at
least 15 seconds and the same component persists for two diagnostics checks.

This excludes ordinary queues, STOP waiting, redirection waiting, and temporary
conflicts that do not close a dependency cycle.

`VehicleSimulation.getTrafficDiagnostics()` returns an immutable snapshot.

The snapshot contains moving, waiting, blocked, and deadlocked vehicle IDs,
blocking dependencies, groups, group durations, recovery attempts, and resolved
groups.

The existing branch has no diagnostics panel or compatible debug visualization.

The snapshot is the integration point for a future development-only panel or
visualization.

## Implemented Behavior

Vehicles are never removed because of congestion, waiting time, or a detected
deadlock.

Only successful route completion, explicit simulation reset, and existing
network-edit lifecycle actions remove active vehicles.

Receiving-lane checks continue to block junction entry when a vehicle cannot
clear the conflict area with its body and following gap.

They remain active for uncontrolled, STOP, and YIELD movements.

The current branch has no traffic signal controller.

No signal-specific behavior was added.

Natural recovery remains limited to legal behavior.

The coordinator re-evaluates safe priorities and reservations every step.

The existing rerouting path is used only while a vehicle is still on a lane,
can legally choose another connection, has no leader to pass, and finds a valid
route from its current lane position.

No recovery teleports a vehicle, ignores occupancy, overrides traffic rules, or
forces a movement.

An unresolvable cycle remains stopped and visible until the network or traffic
conditions change.

## Removed Artificial Recovery

The following code path was removed:

- `findGridlockVictim`
- `VehicleSimulation.resolveGridlock`
- `VehicleSimulation.getGridlockResolutionCount`

The `gridlockStandstillSeconds` option was also removed because it configured
vehicle removal rather than driving behavior.

## Regression Coverage

The focused and existing deterministic tests cover the requested scenarios.

- Blocked downstream lane and later recovery:
  `vehicleStress.test.ts`.
- Closely spaced intersections and short receiving lanes:
  `vehicleGridlock.test.ts` and `vehicleRerouting.test.ts`.
- Four-way heavy traffic:
  `vehicleStress.test.ts`.
- Opposing turning movements:
  `junctionSimultaneousMovements.test.ts` and
  `junctionRightOfWayFlow.test.ts`.
- STOP and YIELD priority:
  `vehicleSimulation.test.ts` and `junctionCoordinator.test.ts`.
- Genuine cyclic dependency:
  `vehicleGridlock.test.ts`.
- Naturally resolvable blocking:
  `vehicleStress.test.ts`.
- Physically unresolvable downstream blocking:
  `vehicleGridlock.test.ts`.
- Long queue without a cycle:
  `vehicleGridlock.test.ts`.
- Prolonged waiting without removal:
  `vehicleGridlock.test.ts`.
- Normal route completion:
  `vehicleSimulation.test.ts`.

The short-lane-ring regression accounts for every successfully spawned vehicle
as either active or completed.

It therefore fails if congestion silently removes an active vehicle.

## Performance Comparison

The measurements used the same local machine and the same temporary Vitest
scenario before and after the change.

The scenario places vehicles five units apart on one long lane, then advances
20 fixed steps of 0.02 seconds.

Each value is one sampled elapsed simulation time in milliseconds.

| Vehicles |  Baseline |   Updated | Difference |
| -------- | --------: | --------: | ---------: |
| 100      |   677.672 |   598.405 |     -11.7% |
| 300      |  5577.115 |  5561.521 |      -0.3% |
| 500      | 17122.246 | 15487.620 |      -9.5% |

These samples show no performance regression in this scenario.

They do not prove an improvement because JavaScript timing varies between
runs.

The deadlock analysis is periodic and does not run during every simulation
step.

## Test Results

The implementation was verified with:

- Focused gridlock and diagnostics tests.
- The complete Vitest suite.
- TypeScript type checking.
- ESLint.
- Prettier format checking.
- Production build.

Playwright is not installed or configured on this branch.

No Playwright suite was added or installed.

A browser smoke check opened the development scene, imported a four-way network,
and exercised the automatic-traffic controls without browser console errors.

The browser harness did not advance the automatic fleet beyond zero active
vehicles for that imported scenario.

It therefore does not validate rendered vehicle movement or deadlock
visualization.

Manual browser acceptance with an active vehicle scenario remains required.

## Manual Acceptance Checklist

- Create a queue that blocks a receiving lane.
- Confirm that approaching vehicles stop before the intersection.
- Leave the downstream lane blocked for more than 15 seconds.
- Confirm that every vehicle remains visible.
- Free downstream capacity.
- Confirm that vehicles resume only through legal movements.
- Create a closed ring of stopped vehicles.
- Confirm that the vehicles remain stopped rather than disappearing.
- Inspect `getTrafficDiagnostics()` in development tooling.
- Confirm that a long single queue has no deadlock group.
- Inspect vehicles crossing and turning at a loaded junction for collision-free
  movement.
