# Traffic Management 019.9

## Status

019.9.4 integration is implemented and verified in the current prototype.
Lane Connector and Approach Priority share existing network configuration,
editor history, lane-graph resolution, and active-simulation reconciliation.
No automatic lane-use signs, traffic lights, new priority algorithm, road
profile, or gameplay mechanic is included.

Automated checks pass. Browser verification used the running Vite application
and Chromium viewport emulation. Physical-device and real multi-touch
verification were not performed.

## Architecture

`markingConfiguration.laneMovements` stores explicit per-lane destinations and
arrow visibility. `buildLaneGraph` resolves effective connections; routing,
simulation, and lane-use arrow presentation use that graph. Arrow markings are
derived from the effective movement combination, while visibility remains an
independent marking preference.

`markingConfiguration.approachControls` stores explicit STOP or YIELD rules for
incoming junction/segment pairs. An absent entry means Auto. Traffic signs are
the synchronized presentation for these rules; manual sign tools update the
same semantic configuration. JSON import migrates legacy STOP/YIELD signs while
preserving their placement and orientation.

Both editors update the Road Editor network through its existing undo/redo
history. Splitting a segment remaps endpoint-owned configuration to the
replacement segment that retains that junction. Deleting an owner prunes the
invalid rule and its presentation. Existing custom marking overrides remain
separate from approach priority.

Lane Connector edits rebuild the active lane graph through
`VehicleSystem`. Reconciliation preserves vehicle runtimes and exact positions,
simulation time, destinations, user pause state, completed vehicles, and
vehicles waiting for a route. An admitted vehicle may finish a junction
connection that was removed by the edit; waiting vehicles can resume when a
valid route returns.

Coordinator rebuilds now transfer courtesy agreements, lifecycle timers,
waiting counters, deterministic opportunity sequences, and accumulated courtesy
metrics. State is retained only for junctions and receiving connections that
remain valid in the rebuilt graph. The latest immutable traffic diagnostic
snapshot is also preserved, along with deadlock counters and first-observed
times. The existing short intermediate-lane capacity behavior is unchanged.

## Implemented workflows

- Lane Connector selects a junction, an incoming lane, and valid outgoing lane
  endpoints. Editing changes effective lane connections and re-resolves the
  pavement arrow from those connections. Auto restores automatic connections.
- Approach Priority selects a junction and incoming approach, then assigns
  Auto, STOP, or YIELD. STOP/YIELD synchronize the semantic rule, sign, and
  regional control marking. Auto removes the explicit rule and generated sign.
- Manual sign tools continue to write the shared approach-control configuration.
- Undo/Redo restore semantic configuration and presentation together.
- Network JSON export/import preserves lane movement and approach-control
  settings; legacy sign-only networks migrate on import.
- Road split/delete behavior remaps valid approach ownership and removes
  configurations whose owner no longer exists.
- STOP/YIELD admission uses existing right-of-way, stop completion, yielding,
  courtesy, and collision-safety rules.
- Mobile keeps the compact contextual dock and direct scene targeting. A
  selected approach exposes Auto, STOP, and YIELD without opening tool settings.

## Verification

### Automated

The final full test run passed:

```text
npx vitest run --maxWorkers 1 --testTimeout 15000
Test Files  103 passed (103)
Tests       1013 passed (1013)
```

The new regression coverage verifies courtesy-state and diagnostic preservation
across coordinator rebuilds, approach-control remapping/pruning on topology
changes, and lane-use arrow updates after a connection toggle.
Existing coverage includes route legality, active vehicle preservation,
STOP/YIELD controls, manual sign synchronization, history, JSON compatibility,
short intermediate lanes, and route recovery.

The following checks passed:

- `npm run typecheck`
- `npm run lint`
- `npm run format:check`
- `npm run build`
- `git diff --check`

The production build reports the existing warning for chunks larger than
500 kB. Vitest emits the existing Three.js CommonJS deprecation warning.

### Browser verification

The application was exercised in the running Vite development server using a
prepared four-way network. Desktop checks selected a junction and approach,
assigned STOP, exercised Undo/Redo, edited a lane connection, and inspected the
exported JSON for explicit destinations and visible arrow configuration.
Mobile-sized portrait and landscape viewports checked direct junction,
approach, and lane selection, compact contextual actions, and HUD placement.
Auto was also checked to remove approach-control and sign data.

Screenshots of actual interactions are in `artifacts/`:

- `approach-priority-stop-desktop.png`
- `approach-priority-stop-redo-desktop.png`
- `approach-priority-mobile-selection.png`
- `approach-priority-mobile-bottom-actions.png`
- `approach-priority-yield-mobile.png`
- `lane-connector-desktop-junction-selected.png`
- `lane-connector-desktop-lane-selected.png`
- `lane-connector-desktop-connection-edited.png`
- `lane-connector-mobile-portrait.png`
- `lane-connector-mobile-landscape-junction.png`
- `traffic-management-mobile-landscape.png`

These are manual browser interactions and viewport emulation, not a configured
Playwright E2E suite. The browser context reported `maxTouchPoints=0`; touch
gestures, Offset Pointer/Fixed Crosshair interaction on a touch device, and
physical-device layouts remain unverified. The app emitted one existing
`THREE.Clock` deprecation warning and no runtime console errors during the
successful interaction flow.

## Manual acceptance checklist

- On a physical phone, verify portrait and landscape layout and contextual
  action reachability.
- Verify direct lane/approach selection with single-finger input and camera
  navigation with the supported multi-touch gesture.
- Verify Offset Pointer and Fixed Crosshair behavior on the supported device.
- Visually inspect arrow and STOP/YIELD marking placement on four-way,
  T-junction, one-way, angled, and closely spaced intersections.
- Observe active vehicles across edits and confirm STOP/YIELD behavior,
  courtesy, deadlock prevention, pause state, and route recovery.

No physical-device acceptance or separate performance benchmark is claimed.
