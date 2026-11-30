# Traffic Management 019.9

## Status

Milestone 019.9.3 implements Lane Connector and Approach Priority in the
Traffic Management category.
`markingConfiguration.approachControls` is authoritative for incoming
junction/segment pairs; signs are synchronized presentation objects.
Legacy JSON imports migrate STOP and YIELD signs without changing their
positions or orientations.

Approach Priority controls junction admission through the existing right-of-way
rules. Control edits use the existing network history and simulation
reconciliation paths; they do not reset active vehicles or simulation time.
Manual sign tools write the same approach control configuration.

## 019.9.3 Approach Priority implementation

Approach Priority is available next to Lane Connector in the Traffic
Management catalogue. It highlights junctions, then incoming approaches, and
shows each approach's effective Auto, STOP, or YIELD state on its marker.
Selecting a control writes one approach-level configuration entry, synchronizes
the sign presentation, and participates in the existing undo/redo history.
Auto removes the explicit control and generated sign; existing custom marking
overrides remain intact.

Junction conflict resolution reads explicit approach controls when present and
continues to use legacy signs for older in-memory networks. The existing STOP
completion, yielding, conflict, and courtesy algorithms remain unchanged.
Approach control updates also update sign presentation, so the current
simulation reconciliation path rebuilds priorities without replacing active
vehicles.

The editor uses direct scene selection on desktop and the existing mobile
targeting and camera gesture ownership used by Lane Connector. Physical-device
verification is not implied by browser checks.
On mobile, selecting an approach reveals Auto, STOP, and YIELD in the bottom
dock without opening tool settings.

## 019.9.3 verification

The full Vitest suite passed with 102 test files and 1003 tests using one worker
and a 15-second test timeout. TypeScript, ESLint, Prettier, `git diff --check`,
and the production build passed. The build reports the existing large-chunk
warning.

Browser checks exercised the Traffic Management catalogue, four-way and
T-junction selection, approach control assignment, control markers, and the
compact mobile viewport controls. Screenshots are available at
`artifacts/approach-priority-stop-desktop.png`,
`artifacts/approach-priority-mobile-selection.png`,
`artifacts/approach-priority-mobile-bottom-actions.png`, and
`artifacts/approach-priority-t-junction.png`. No physical-device verification
was performed.

## Historical 019.9.4 verification

The milestone was incomplete at the time of this verification.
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
