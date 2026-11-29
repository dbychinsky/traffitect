# Traffic Management 019.9

## Status

Milestone 019.9.3 is incomplete.
The Lane Connector is available in the Traffic Management category.
Approach Priority is not implemented.

## Existing foundation

The lane movement configuration can store explicit outgoing lane owners.
The lane graph resolves those owners against physically validated candidate
connections and trajectories.
The editor store can toggle a destination and record undo and redo.
The existing movement-type editor reads the effective graph.

Traffic signs currently remain the source of approach control.
The requested semantic approach-control migration has not been implemented.

## Sign changes and simulation

When a network update changes traffic signs without changing road geometry,
`VehicleSystem` now uses the existing lane graph reconciliation path instead
of resetting the simulation.
This path rebuilds the junction coordinator using the updated signs.
Targeted tests cover change detection and preservation of an active vehicle.

Reconciliation constructs a new junction coordinator.
Preservation of active courtesy agreements and all deadlock diagnostics across
that rebuild has not been verified.

## Verification

The targeted simulation, network change, and lane movement test files passed
with 78 tests.
TypeScript, ESLint, Prettier, and the production build passed.
The production build reported a large chunk warning.
Browser and physical-device verification were not performed for 019.9.3.

## Remaining work

- Implement the Approach Priority editor and the authoritative control model.
- Migrate legacy signs without losing their position or orientation.
- Derive and validate automatic presentation and preserve manual overrides.
- Verify courtesy and deadlock state across traffic configuration changes.
- Complete persistence, lifecycle, browser, and manual acceptance scenarios.

## 019.9.4 verification status

The final traffic management milestone remains incomplete.
At the time of that verification, the editor catalogue did not expose
Lane Connector or Approach Priority.
The authoritative approach-control model and legacy sign migration are not
implemented.
The representative traffic management workflow therefore cannot be accepted.

The full Vitest suite passed with 96 test files and 967 tests using one worker.
TypeScript, ESLint, Prettier, `git diff --check`, and the production build passed.
The build reported a large chunk warning.
Browser snapshots at desktop and mobile viewport sizes showed the existing
editor categories but no Traffic Management category.
No browser console errors were observed during those snapshots.
This is not a functional traffic management or physical-device test.

Courtesy agreement and deadlock diagnostic preservation across coordinator
rebuilds remain unverified.
No performance measurement or physical-device acceptance was performed.

## Lane Connector editor

The Traffic Management catalogue exposes the Lane Connector on desktop and
mobile.
Activating the tool highlights junctions with validated lane trajectories.
Select a junction to display its participating lane centerlines and small,
hollow incoming-lane markers.
Select an incoming lane to show only valid outgoing endpoints and trajectories.
The selected incoming endpoint marker is removed to avoid obscuring the choices.
The mobile crosshair is hidden while junction markers are active so it cannot
cover the junction target.
Select an outgoing endpoint to toggle that connection.
The Auto action restores automatic assignment.
Back returns to the preceding selection stage.
Invalid stored connections are reported for the selected incoming lane.

Desktop and mobile select junctions and lane endpoints directly in the scene.
On mobile, a single tap selects a target and multi-touch remains available for
camera navigation.
The editor stores no overlay geometry in the network.
Connection changes use the existing editor history and lane graph resolution.
Arrow visibility remains independent of lane connections.

The available browser checks cover a desktop connection edit and mobile
confirmation with a prepared four-way network.
Manual visual acceptance and physical-device verification remain necessary.
