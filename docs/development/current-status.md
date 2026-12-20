# Current Development Status

## Checkpoint

- Branch: `develop/021-gameplay-scenario`.
- Milestone: 021 Gameplay Scenario, with experimental 021.4a Lane Change
  Foundation and standalone 021.4b.1 marking eligibility.
- Handoff baseline: `a304b14` - Fix lane change trajectory visualization.
- Current checkpoint: 021.4b.1 semantic marking eligibility completed.
- Next checkpoint: 021.4b.2 integration into maneuver admission and
  post-signaling revalidation, pending confirmation.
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

## Limitations and unresolved problems

- Autonomous lane changing is not enabled in Sandbox or Morning Rush.
  Marking eligibility is not integrated into experimental requests.
- Experimental lane-change simulations reject graph reconciliation even without
  an active maneuver and reject additional spawns during active maneuvers.
  Reservations hold entire lanes rather than longitudinal gaps.
  Production-scale performance is unverified.
- Existing rerouting can choose an alternative network exit if the original
  destination is unavailable.
  Scenario completion accounting observes vehicle completion, not whether the
  original scenario destination was reached.
  Do not assume destination preservation for future autonomous routing.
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

- Integrate marking eligibility into actual lane-change admission and
  trajectory validation without enabling autonomous lane changes.
- Validate the entire boundary crossing, not only the starting position.
- Revalidate after signaling using current maneuver geometry.
- Cover changes in marking, segment distance mapping, prohibited intervals,
  safety regressions and rejection behavior with focused tests.
- Describe the data flow and risks before implementation.
  Obtain approval for any significant architectural change.

## References

- [Architecture overview](../architecture/overview.md)
- [Vehicle Routing and lane-change fixture](../features/vehicle-routing.md)
- [Morning Rush](../features/morning-rush.md)
- [Longitudinal marking management](./longitudinal-marking-management.md)
- [Traffic Lights](../features/traffic-lights.md)
- [Testing guide](./testing.md) and [E2E testing](./e2e-testing.md)
