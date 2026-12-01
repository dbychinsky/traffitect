# Development Roadmap

## Current Status

The `develop/019-mobile-support` branch contains the integrated 019 work.
Milestone 020.0 work on `develop/020-traffic-lights` currently covers the
Junctions category, intersection selection, Lane Connector, and Approach
Priority. Its broader contextual editing scope is still incomplete.
Branch 020 final acceptance remains open.
See [`branch-020-final-acceptance.md`](./branch-020-final-acceptance.md).
Traffic signal configuration and support placement still have open issues.
See [`traffic-signal-defects-020-6.md`](./traffic-signal-defects-020-6.md).
Final 019 branch checks are recorded in
[`branch-019-final-acceptance.md`](./branch-019-final-acceptance.md).
Physical-device mobile acceptance and representative performance measurements
remain outstanding; browser viewport emulation does not close those items.

## Completed Milestones

- 018.1-018.5: Road marking management and integration are complete. This
  includes STOP/YIELD control markings, longitudinal markings, lane-use arrows,
  pavement words, and integration with the road network, editor, history, and
  JSON persistence.
- 019.1-019.5: Mobile layout, camera, construction input, contextual HUD, and
  tool interaction iterations are implemented.
- 019.6 and 019.6.1: Mobile input architecture, Offset Pointer targeting, and
  camera gesture ownership fixes are implemented. Physical touch acceptance is
  still deferred.
- 019.7: Supported pavement word markings are implemented; SCHOOL, BUMP, and
  HUMP remain future templates.
- 019.8: Road markings are integrated with geometry, editor history, persistence,
  and desktop/mobile input.
- 019.9: Lane Connector, Approach Priority, and active-simulation reconciliation
  are implemented. Compatible vehicles and simulation diagnostics are preserved
  across the supported configuration edits.
- 019.10: Eligible roadside R3-8 and R3-7 lane-use signs are derived from
  effective lane connections, with per-approach visibility overrides.
- 019.11: Final branch acceptance is documented. Automated checks passed and
  representative browser-emulated views were inspected. See the acceptance
  report for exact evidence and remaining limitations.

## Next Milestone

- 020.1 Traffic Lights is implemented on `develop/020-traffic-lights`. It adds
  validated fixed-step signal programs, red/yellow/green admission, contextual
  desktop/mobile controls, scene presentation, and JSON persistence. The
  internal phase editor is temporarily hidden from players. See
  [`Traffic Lights`](../features/traffic-lights.md).
- Automatic program grouping prioritizes compatible opposing straight
  movements. Narrow junctions can still require long protected-turn cycles.
- Complete the remaining broader 020.0 contextual editing work separately.
  Road/sign/marking contextual workflows, generalized selection halos, and full
  viewport acceptance remain outstanding; their absence does not imply they are
  implemented by 020.1.

## Deferred Requirements

- Complete physical-device acceptance for supported mobile devices, including
  portrait and landscape layouts, safe areas, native touch dispatch, gesture
  transitions, pointer cancellation, and camera responsiveness.
- Measure representative simulation and rendering performance at zero, 10, 25,
  and 50 vehicles on target devices. The approximately 500-vehicle, 60 FPS goal
  remains a long-term target, not a verified capability.
- Extend generated sign applicability beyond the implemented lane combinations.
  Validate sign placement, sight distance, mounting, dimensions, and regulatory
  compliance before treating generated signs as engineering guidance.
- Consider overhead lane-use signs and additional jurisdiction-specific sign
  systems only after separate requirements and approval.
- Full city development, zoning, broader construction gameplay, accounts,
  backend services, and cloud saves remain out of scope until separately
  approved.
