# Traffic Lights

## Scope

Traffic Lights is a junction-level contextual tool.
Players can install, enable, disable, remove, and restore an automatic program.
The manual phase editor is implemented internally but temporarily hidden from
players.
Programs are stored with the road network and participate in undo/redo and
development JSON import/export.
Old network JSON without `trafficSignalControllers` remains valid.

## Movement permissions

Each controller may store a typed `movementPermissions` entry for every lane
connection at its junction. The permission is independent of the phase's green
indication:

- `protected` permits entry on its scheduled green, subject to the existing
  junction conflict and capacity checks.
- `permissive` is eligible on green but must yield to conflicting priority
  traffic. A red indication stops it unless the separate right-on-red policy
  permits an eligible completed stop.
- `prohibited` denies green admission for the movement and must not appear in a
  green phase.
- `rightOnRedPolicy` is a separate `allowed` or `prohibited` rule for right
  turns on circular red. It does not change the movement's green permission.

When `movementPermissions` is absent, the controller retains its legacy
semantics: movements listed in phases are protected, and validation requires
every permitted lane connection to have a green phase. This keeps existing
saved networks and controller data compatible.

Enabled controllers with explicit permissions must name every lane connection
exactly once. Protected movements require a green phase and conflicting
protected movements may not share one. Permissive movements may have a green or
red indication and may share a phase with conflicting movements because their
future yielding check, not protected-phase exclusion, will govern entry.
Prohibited movements cannot be listed in a phase. Unknown, duplicate, or
incomplete permission references invalidate the controller.

The runtime exposes green permission separately from signal indication and
right-on-red policy. Signal admission returns protected eligibility, permissive
eligibility, right-on-red eligibility, or stopped status. The
`JunctionCoordinator` retains final control over junction entry, so permissive
green and right-on-red are never treated as unrestricted protected green. The
existing presentation displays phase indications and does not infer permission
from green.

Network JSON parsing validates and round-trips optional movement permissions
and right-on-red policies.
Older JSON that omits them remains unchanged.
The permission model does not add editor controls.

Programs refer to stable lane-connection IDs.
Automatic generation groups incoming physical lanes by their road approach.
It pairs opposing approaches using local lane tangents, not world axes.
Straight and right movements are protected and left movements are permissive.
The conflict graph must confirm that protected movements do not conflict and
that any shared-phase turn conflict is between opposing approaches.
An ordinary four-way intersection has two phases with an illustrative 44-second
cycle: each phase has 18 seconds green, 3 seconds yellow, and 1 second all-red.
T-junctions and one-way approaches use the same grouping when compatible.
Roads of every width can meet at a signalized junction, including asymmetric
roads.
When two lanes of one road lead into the same lane, because the road is narrower
behind the junction, both get green together.
The lane nearer to the centre is permissive there and gives way to the outer
lane.

The generator falls back to protected conflict-free movement groups when local
lane tangents are invalid or inconsistent, there are more than four incoming
approaches, opposing matches are ambiguous, or the proposed grouping fails the
geometric conflict checks.
Fallback programs can have more phases and longer cycles.
Unresolved movement trajectories prevent generation instead of being treated as
safe.
Only effective lane connections are included, including Lane Connector
restrictions.
Existing programs remain unchanged on import and startup.
When a road is built, removed, or upgraded, a program that no longer fits the
lanes of its junction is generated again. Programs that still fit stay unchanged.
Restore automatic explicitly replaces the phases while retaining applicable
right-on-red policy overrides.
Imported and edited enabled programs remain subject to validation.

## Permissive admission

For a permissive movement on green, the coordinator uses the shared geometric
conflict graph and right-of-way decisions to find conflicting priority traffic.
An approaching priority vehicle makes the permissive movement wait when it is
moving faster than `0.3` units per second, is not blocked or queued behind a
standing approach head, and its estimated time to the junction coordination
window is at most the permissive vehicle's estimated clearance time plus a
`0.5` second safety margin.

The estimates use current speed, desired speed, acceleration, approach distance,
comfortable braking distance, movement length, vehicle length, and following
gap. Oncoming timing is limited to the existing six-second coordination
horizon. The clearance estimate includes the full movement and receiving gap;
it is conservative about junction clearance and optimistic about traffic ahead.
This permits a turn through a measured safe gap without requiring every
oncoming approach to become empty. Every conflicting movement already in the
junction, committed approach within the unsafe gap, active admission grant, or
blocked receiving lane remains a hard stop.

Protected signal movements have priority over conflicting permissive movements.
Other traffic uses the existing resolved priority graph, including the
left-turn-yields-to-oncoming-straight and
left-turn-yields-to-oncoming-right rules. Compatible movements without a
geometric conflict may proceed together. Courtesy agreements cannot waive a
permissive movement's signal or gap-yield restriction.

## Right on red

The implemented US region preset allows right turns on circular red by default.
Simulations without a regional policy fail closed and prohibit right-on-red.
Controllers may override the regional default with `rightOnRedPolicy`.
A movement-level `rightOnRedPolicy` overrides its controller and may represent
a red-arrow restriction without changing that movement's green permission.

Right-on-red applies only to a right-turn movement on circular red. The vehicle
must complete a full stop at its effective junction stop position before it can
request entry. Straight and left movements remain stopped on red.
Right-on-red is never admitted during an all-red interval. No left-on-red
exception is implemented.

After the stop, the coordinator still checks geometric conflicts, junction
occupancy, conflicting moving or committed traffic within the unsafe gap, active
grants, receiving-lane capacity, and blocked exits. A completed stop is cleared
when its stop position or approach geometry changes. Courtesy agreements cannot
bypass these checks.

The typed policy is stored separately from green movement permissions and
round-trips through development JSON.
An independent right-turn head displays a circular red when right-on-red is
allowed and a red arrow when it is prohibited.
This is a game-scale traffic rule, not a jurisdiction-specific legal
determination.

## Traffic behavior

`TrafficSignalRuntime` advances through green, yellow, and all-red intervals on
the simulation's fixed step. Red approaches are stopped. Vehicles on yellow stop
when they have enough comfortable braking distance and continue when stopping
would risk leaving them in the junction. Vehicles already committed to a
connection are not stopped by a phase transition.
An existing running simulation advances signal timing even when no vehicles are
active.
Pausing the simulation freezes signal timing until it resumes.
The scene does not create a simulation until traffic is started or vehicles are
spawned, so signals do not cycle before then.
Time spent waiting for a red signal does not trigger a route detour.
Vehicles may still reroute when blocked for other reasons during a green phase.

Signal admission supplements, rather than replaces, the existing junction
coordinator. Conflict occupancy, vehicle commitment, receiving-lane capacity,
and blocked exits remain authoritative safety checks. Red and all-red indications
stop new admissions. Yellow retains the existing stopping-distance dilemma-zone
rule. Vehicles already occupying a connection continue to clear it.
Approach-priority signs and controls are ignored only at an active, valid
signalized junction. A disabled, removed, or invalidated controller uses the
existing approach-priority behavior. Road edits retain stored controller data
for recovery, but a program whose connection IDs no longer cover the junction is
not admitted by the simulation.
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

Signal heads are supported on roadside poles and short mast arms.
Movements on the same incoming lane share a head when their phase membership
and indication restrictions are compatible throughout the program.
Ordinary through movements and compatible permissive turns use circular red,
yellow, and green lamps.
Protected left turns and independently controlled right turns retain directional
indications.
An independent right-turn head uses circular red if right-on-red is allowed.
Incompatible movements have separate heads on the same lane.
Heads on a lane are ordered from left to right from the driver's perspective.
A shared approach support is placed once per incoming road.
Its roadside candidates follow the signed pavement boundary and local road
tangent on the incoming driver's right.
The search checks the pole footprint against rendered road and junction
pavement, rendered crosswalk stripes, existing traffic signs, generated
pedestrian crossing signs, lane-use signs, and other signal supports.
Candidates are tried in a fixed order along the approach.
If none is clear, the placement reports `no-valid-support` and the renderer
omits the pole and its mast arm rather than using an obstructed location.
The head remains visible without a support in that case.
The pole and mast arm meet at the top of the signal housing.
Each incoming lane has a stop line at the simulation's effective crossing or
control-line stop distance, or the default junction stop distance.
The selected Traffic Lights tool shows movement trajectories and
their current phase status. The compact settings are available in desktop and
mobile HUD layouts.
The internal manual editor and its draft preview are not accessible during
normal gameplay.
Existing saved programs are not replaced unless the player selects Restore
automatic.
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
Signal heads are placed close to the junction end of each incoming lane.

The standard four-way editor intersection was inspected before and after head
grouping at the same camera angle.
The [before image](../development/images/signal-heads-before-020-8-1e-3e-1.png)
shows three housings over a shared lane.
The [after image](../development/images/signal-heads-after-020-8-1e-3e-1.png)
shows one housing per shared lane and a circular red lamp.
The images do not validate support clearance or asymmetric road placement.

The revised support placement was visually reviewed on a
[standard four-way intersection](../development/images/signal-poles-standard-020-8-1e-3e-2.png)
and on the
[asymmetric T-junction of the development fixture](../development/images/signal-poles-asymmetric-020-8-1e-3e-2.png).
