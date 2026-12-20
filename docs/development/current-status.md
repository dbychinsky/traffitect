# Current Development Status

## Checkpoint

- Branch: `develop/021-gameplay-scenario`.
- Milestone: 021 Gameplay Scenario, with experimental 021.4a Lane Change
  Foundation, 021.4b marking eligibility, 021.4c turn planning, and initial
  021.4d discretionary passing.
- Handoff baseline: `a304b14` - Fix lane change trajectory visualization.
- Current checkpoint: 021.4e.3a route ownership and maneuver priorities in
  experimental simulations.
- Next checkpoint: integrate an opt-in into gameplay modes and complete their
  browser acceptance and performance measurements.
  See the [roadmap](./roadmap.md) for the approved sequence.

## Verified implementation

- The editor supports freeform road construction, markings, lane connections,
  approach controls and traffic signals.
  Asymmetric profiles are implemented with documented acceptance limits.
- Sandbox and Morning Rush share the editor and fixed-step traffic simulation.
  Morning Rush has four semantic locations, weighted seeded trip demand,
  bounded pending trips, adjustable weights, access markers and development
  accounting.
  Mode switching resets traffic and preserves the Sandbox network and history
  in memory.
- Experimental explicit lane changes select adjacent same-direction lanes,
  check sampled vehicle footprints against pavement and hand off to a
  continuation route.
  Sampling is not a continuous swept-volume proof.
  A roughly 1.8-second target is subject to geometry and vehicle constraints.
  A 0.5-second signal lead precedes revalidation and trajectory rebuilding at a
  fixed-step boundary.
  Gap acceptance, dual-lane occupancy, following, collision previews and
  conservative whole-lane reservations support controlled multi-vehicle tests.
- `/dev/lane-change` provides single-vehicle straight and curved scenarios and
  traffic presets on a straight one-way road.
  Its trajectory overlay follows revalidated geometry independently per
  vehicle and retains successful trajectories for inspection.
- A standalone marking eligibility query resolves the logical divider and
  effective automatic and overridden intervals at one segment position.
  Dashed and disabled are permitted, while solid and double-solid are
  prohibited.
  Unknown geometry and opposing lanes fail closed.
  This policy treats single-solid as prohibited without claiming universal US
  legal validity.
- Experimental admission checks a conservative circumscribed vehicle footprint
  along the complete piecewise-linear trajectory against a precomputed
  marking snapshot.
  It repeats the check after signaling when the trajectory is rebuilt.
  The fixture includes dashed, solid and post-signaling rejection presets.
- A standalone planner resolves the next adjacent lane for an intended turn
  using the effective Lane Connector graph and the route's exact destination.
  It validates route paths but does not request or execute a lane change.
- `/dev/lane-change` includes opt-in mandatory-turn execution in the left-turn,
  right-turn, and occupied-target presets.
  It plans on fixed-step boundaries, uses existing marking-aware request and
  revalidation, retries rejected requests, holds before the junction while the
  required lane remains unsafe, and preserves the intended destination across
  physical lane-change handoffs.
- `/dev/lane-change` includes opt-in passing of slower vehicles in development
  scenarios.
  Vehicles evaluate a slower leader, request a safe adjacent left lane change,
  pass, and return right after gaining clearance and safe admission.
  Mandatory turn intent takes precedence, and a cooldown prevents immediate
  repeated passes.
  Occupied target gaps, stopped leaders, and prohibited markings leave the
  vehicle on its route.
- New vehicles may spawn during an active lane change when their complete route
  does not use either lane reserved by an active maneuver.
  The route-wide check is conservative and remains in the experimental scope.
- Road, lane-connector, and marking edits reconcile active experimental
  maneuvers.
  Signaling maneuvers are cancelled before lateral movement and their
  reservations are released.
  Executing maneuvers keep their captured trajectory when both lane geometries
  remain unchanged, and their continuation is rebuilt toward the original
  destination.
  If either occupied lane changes or disappears, the vehicle is held at its
  exact current position without a reservation.
  Undo can resume the saved maneuver only after both original lane geometries
  return.
  A destination disconnected during an executing maneuver is preserved and the
  vehicle waits on the target lane after finishing the physical transition.
- Editor browser acceptance covers road construction and removal, marking
  changes, Lane Connector edits, Undo, and Redo.
  Paused automatic traffic remains present at the same positions during road
  construction and Lane Connector edits.

## Limitations and unresolved problems

- Autonomous lane changing is not enabled in Sandbox or Morning Rush.
  Experimental marking snapshots are immutable and must be rebuilt for road
  or marking changes.
- Mandatory-turn execution is available only through the experimental fixture
  API.
  It is not enabled in Sandbox or Morning Rush.
- Discretionary overtaking is available only in the experimental fixture.
  Delay-based queue avoidance and traffic distribution are also available only
  in selected experimental fixtures.
  None is enabled in Sandbox or Morning Rush.
- The circumscribed footprint can reject a physically permissible maneuver.
  Snapshot checks cover the simulation's piecewise-linear path, not an
  independently verified swept volume of the original cubic curve.
- A new vehicle route that uses any lane reserved by an active maneuver is
  rejected until the reservation ends; disjoint routes may spawn.
  Reservations hold entire lanes rather than longitudinal gaps.
  Experimental lane changes cannot currently be started through the editor UI;
  active maneuver reconciliation is therefore covered by simulation tests.
  Production-scale performance is unverified.
- Detours preserve an assigned destination.
  When no alternate route reaches it, the vehicle waits and retries.
  Some network configurations can remain blocked indefinitely.
- Morning Rush counts a completed trip only when its vehicle reaches a valid
  arrival endpoint of its semantic destination.
- The corrected receiving-lane check and destination-preserving detours pass the
  seeded Morning Rush gridlock regression.
  This does not prove that every network is deadlock-free.
- The [020 final acceptance](./branch-020-final-acceptance.md) remains open.
  Historical [signal defects](./traffic-signal-defects-020-6.md) have later
  implementation changes but are not automatically accepted.
  Physical mobile acceptance and representative performance measurements remain
  outstanding.
- Traffic signals do not cycle until a simulation exists.
  Their manual phase editor is hidden, and signal geometry and timings are not
  certified engineering guidance.
- Browser tests and captured screenshots do not prove physical-device behavior,
  visual correctness from every angle or collision safety between samples.
  Workers and persistent scenario saves are not implemented.
- `src/traffic/lanes/regressionDiagnostics.test.ts` prints connectivity
  diagnostics without assertions.
  Its presence is not evidence that the printed connectivity is correct.

## Next checkpoint acceptance

- Validate route-preserving spawn behavior, route restrictions, deadlock, and
  collision handling in Sandbox and Morning Rush.
- Add browser acceptance for autonomous lane changes when an editor or gameplay
  entry point is available.
- Measure performance on representative workloads.
- Keep autonomous lane changes out of normal gameplay until the full 021.4e
  acceptance is complete.

## References

- [Architecture overview](../architecture/overview.md)
- [Vehicle Routing and lane-change fixture](../features/vehicle-routing.md)
- [Morning Rush](../features/morning-rush.md)
- [Longitudinal marking management](./longitudinal-marking-management.md)
- [Traffic Lights](../features/traffic-lights.md)
- [Testing guide](./testing.md) and [E2E testing](./e2e-testing.md)
