# Traffic Lights

## Scope

Traffic Lights is a junction-level contextual editor tool. It can generate a
deterministic automatic program or edit protected phases, phase green times,
yellow transition time, and all-red clearance time. Programs are stored with the
road network and participate in undo/redo and development JSON import/export.
Old network JSON without `trafficSignalControllers` remains valid.

Programs refer to stable lane-connection IDs. The automatic generator groups
movements only when the validated geometric intersection-conflict graph reports
no conflict between them. A junction with unresolved movement trajectories
cannot receive a generated active program. Manual programs are validated before
an enabled edit is saved; every permitted movement must be covered, and
conflicting movements cannot share a protected-green phase. Imported enabled
programs are subject to the same validation.

## Traffic behavior

`TrafficSignalRuntime` advances through green, yellow, and all-red intervals on
the simulation's fixed step. Red approaches are stopped. Vehicles on yellow stop
when they have enough comfortable braking distance and continue when stopping
would risk leaving them in the junction. Vehicles already committed to a
connection are not stopped by a phase transition.

Signal admission supplements, rather than replaces, the existing junction
coordinator. Conflict occupancy, vehicle commitment, receiving-lane capacity,
and blocked exits remain authoritative safety checks. Approach-priority signs
and controls are ignored only at an active, valid signalized junction. A
disabled, removed, or invalidated controller uses the existing approach-priority
behavior. Road edits retain stored controller data for recovery, but a program
whose connection IDs no longer cover the junction is not admitted by the
simulation.
When a junction node is removed, its controller is removed with it.
Development JSON export preserves invalid programs as disabled controllers so
they can be imported and repaired without activating them.
This changes only the exported copy, not the current editor state.

Editing a live program reconciles the simulation without resetting vehicles and
places the changed controller in an all-red interval before its edited program
starts. Unchanged programs retain their phase timing when the simulation is
reconciled.
Yellow and all-red intervals must each be at least one second, including in
imported enabled programs.
These minimums are simulation safeguards, not regulatory timing calculations.

## Geometry and presentation

Signal heads use circular red, yellow, and green indications with movement
arrows, supported on roadside poles and short mast arms. Each incoming lane
movement has a head; a shared approach support is placed once per incoming road.
Each incoming lane has a stop line at the simulation's effective crossing or
control-line stop distance, or the default junction stop distance.
The selected Traffic Lights tool shows movement trajectories and
their current phase status. The compact settings are available in desktop and
mobile HUD layouts.
While a phase draft is open, the movement overlay previews the selected draft
phase rather than the live phase.
Green lines indicate included movements, red lines indicate conflicts, and
neutral lines indicate other available movements.
The traffic signal heads and simulation continue to use the committed program.
Closing or cancelling the draft returns the overlay to the live presentation.
Selecting the tool on mobile opens the settings and its automatic-program
creation action without requiring a separate settings-panel tap.

Signal and stop-line positions are game-scale geometry derived from lane
centerlines and road width. They are illustrative and are not an engineering
design or regulatory-compliance tool. The current model does not provide
pedestrian signal phases, protected/permissive turn sub-phases, coordination
between junctions, detector actuation, adaptive timing, or jurisdiction-specific
signal warrants and clearance calculations. Yellow and all-red durations are
explicit player-configurable values; defaults are illustrative only.
Signal supports and heads are scaled relative to the passenger-car models.
