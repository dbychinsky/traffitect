# Branch 019 Final Acceptance

## Completion Status

The `develop/019-mobile-support` branch completed final integration checks for
the implemented 019 scope. No reproducible behavioral regression was found, so
no source-code behavior change was made. Documentation statements that
contradicted the integrated behavior or milestone status were corrected.

This is automated and browser-emulated acceptance, not physical-device
acceptance. Physical mobile checks and representative performance measurements
remain outstanding.

## Verified Functionality

The integrated implementation and regression suite cover:

- Road construction, straight and curved geometry, junctions, and road history.
- Mobile camera input, target selection, and separation of editor targeting
  from camera gestures.
- Compact contextual mobile HUD and direct scene selection for traffic tools.
- Lane Connector and Approach Priority using the effective lane graph and
  existing road editor configuration.
- Manual and automatic road markings, including supported pavement words and
  lane-use arrows.
- STOP/YIELD approach controls and generated R3-8/R3-7 lane-use signs.
- Driver-perspective lane ordering, sign eligibility, straight and curved sign
  placement, and agreement between signs and effective lane movements.
- Visibility overrides independent of lane connectivity and simulation state.
- Active vehicle and route reconciliation, pause state, courtesy agreements,
  and deadlock diagnostics across supported lane/control edits.
- Network JSON validation, migration, import/export, and undo/redo coverage.

Unsupported generated-sign combinations are omitted rather than approximated.
The implementation does not claim regulatory engineering compliance.

## Confirmed Defects and Fixes

No behavioral defect was reproduced during this acceptance pass; no gameplay,
rendering, or interaction code was changed.

The following documentation inconsistencies were confirmed and corrected:

- `docs/features/vehicle-routing.md` incorrectly said every network change reset
  simulation. It now distinguishes geometry/topology resets from lane/control
  reconciliation that preserves compatible active simulation state.
- `docs/features/junction-right-of-way.md` incorrectly said traffic signs were
  not implemented. It now identifies STOP/YIELD controls as implemented and
  traffic lights as not implemented.
- `docs/development/mobile-support-final-acceptance.md` contained an obsolete
  018 road-marking roadmap with completed work shown as pending. It now points
  to the consolidated roadmap.

## Automated Verification

Commands run on the final source tree:

- `npx vitest run --maxWorkers 1 --testTimeout 15000` - passed: 105 test files,
  1,027 tests.
- `npm run typecheck` - passed.
- `npm run lint` - passed.
- `npm run format:check` - passed.
- `npm run build` - passed. The build reports the existing warning for bundles
  larger than 500 kB.
- `git diff --check` - passed.

Vitest emitted the existing Three.js CommonJS deprecation warning and a
non-failing environment timing advisory. No test failures were reported.

## Browser Evidence

Manual Chromium browser emulation used the Vite development server. A T-junction
was imported through the Network JSON UI; the rendered intersection and generated
roadside signs were inspected, and Undo/Redo controls were exercised. The page
reported zero console errors and one existing `THREE.Clock` deprecation warning.

Viewport screenshots:

- `artifacts/019.11-acceptance-t-junction-3d.png`
- `artifacts/019.11-acceptance-mobile-portrait.png` (390 x 844 CSS pixels)
- `artifacts/019.11-acceptance-mobile-landscape.png` (844 x 390 CSS pixels)
- `artifacts/lane-use-signs-019-10-arrows.png` (earlier four-way R3-8 and
  corresponding pavement-arrow view)

This verifies selected browser rendering and viewport layouts only. It does not
verify physical touch dispatch, native safe-area behavior, device GPU performance,
or all gesture combinations. The screenshots are local browser evidence and are
not a physical-device acceptance record.

## Known Limitations

- Physical-device verification has not been performed.
- Performance at representative vehicle counts has not been measured. Browser
  emulation is not a performance benchmark.
- Generated sign eligibility is intentionally limited. Sign geometry and
  placement are prototype-scale safeguards, not regulatory compliance review.
- Traffic lights, overhead lane-use signs, and additional sign/jurisdiction
  systems are not implemented.
- Production build output retains the existing large-chunk warning.

## Deferred Requirements

See [`roadmap.md`](./roadmap.md) for the consolidated milestone status and
preserved deferred requirements. In particular, physical-device checks and
performance measurements remain necessary before declaring mobile support fully
accepted. The long-term 500-vehicle target is not an implemented capability.

## Manual Acceptance Checklist

- On each supported physical device, inspect portrait and landscape HUD layout,
  control reachability, keyboard/focus behavior where applicable, and safe areas.
- Exercise single-finger targeting, Offset Pointer, Fixed Crosshair, camera pan,
  pinch, rotation, pointer cancellation, and transitions between editor and
  camera gesture ownership.
- Inspect straight, curved, angled, T, and four-way intersections for road
  geometry, pavement markings, generated sign orientation, lane ordering,
  placement, and sign/arrow consistency.
- Change lane connections and approach controls while vehicles are active;
  verify route availability, vehicle state, courtesy agreements, deadlock
  diagnostics, pause/resume, and recovery after Undo/Redo.
- Export and re-import representative networks and verify semantic marking,
  approach-control, and visibility settings.
- Measure simulation and rendering at zero, 10, 25, and 50 vehicles on target
  devices using a dedicated profiling scenario.

## Git and Readiness

- Branch: `develop/019-mobile-support`.
- Acceptance started from commit `a8812e9` (`Add generated lane-use control
signs`), matching the remote branch at start.
- No commit, push, merge, or new branch was created.
- The working tree contains only the acceptance and documentation updates.

Recommendation: the 019 implementation is ready for milestone 020 planning and
for implementation after explicit authorization. This recommendation does not
close the outstanding physical-device or performance acceptance items, and this
report does not start milestone 020.
