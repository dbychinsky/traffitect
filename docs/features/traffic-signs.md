# Junction Traffic Signs

## Scope

The current implementation includes semantic STOP and YIELD signs and
automatically derived US lane-use control signs (R3-8 and eligible R3-7).

Signs are associated with an incoming road approach identified by its junction
node and road segment. They are not attached to individual lanes.

Manual sign placement exposes three modes in the Road tools panel:

- `Place STOP sign`
- `Place YIELD sign`
- `Remove traffic sign`

The pointer selects a valid approach from the generated lane graph. A second
sign on the same approach replaces the existing sign instead of creating a
duplicate. Sign changes participate in the road editor undo and redo history.

Approach-level right-of-way is stored in
`markingConfiguration.approachControls`; signs are presentation objects.
The Approach Priority tool assigns Auto, STOP, or YIELD to the whole incoming
road approach and synchronizes the generated sign and regional control marking.
Approach markers show the control as text inside a color-coded ring.
Legacy JSON without approach controls migrates its STOP and YIELD signs while
preserving their positions and orientations.

Lane-use control signs are derived from each approach's effective
`LaneGraph.connections`; they do not create or alter lane connections. R3-8 is
shown for supported two- or three-lane approaches with distinct effective
movement sets. A two-lane approach with an exclusive outer turn lane and an
adjacent straight movement uses R3-7 instead of a duplicate R3-8. Unsupported
or unplaceable approaches are omitted rather than guessed.

The Approach Priority settings expose presentation-only `Automatic` and
`Hidden` modes for generated lane-use signs. Missing configuration means
Automatic; only a semantic hidden override is persisted. This visibility does
not change lane connectivity, routing, traffic rules, or simulation state.

## Traffic behavior

STOP signs require a vehicle to stop before entering the junction. The vehicle
keeps a per-connection completion state so the mandatory stop is not restarted
on every fixed simulation step. The completion check accepts the vehicle's
safe following gap around the geometric sign position, because the motion
planner stops the vehicle center before the sign position.

The completion state is independent from junction admission. It remains latched
while the vehicle waits for conflicting traffic and resets after the vehicle
leaves the connection.

The vehicle's stopping position uses the same sign projection onto the incoming
lane geometry as the generated STOP line.
The STOP line and the YIELD row keep at least 4 ft before the crosswalk of the
approach, or before the lane end without a crosswalk, as described in
[Road Markings](road-markings.md).
A vehicle at a STOP or YIELD sign stops in front of the upstream edge of the
painted marking, including the line width. The required centre clearance
includes half of the vehicle length plus a gap of 0.12, so the front bumper
remains just behind the line.

YIELD signs wait for conflicting priority traffic. They do not block movements
that have no geometric conflict.

Signs and pavement markings are independent.
A player can disable or move the STOP or YIELD marking of a signed approach.
A STOP sign without its line still requires a full stop at the farther of the
sign position and the crosswalk.
A YIELD sign without its row still yields.
A STOP line or YIELD row without a sign only sets the waiting position of a
vehicle that has to wait anyway. It adds no stop and no priority rule.
See [STOP and YIELD Marking Management](../development/stop-yield-marking-management.md).

The approach-control rule runs before road-weight, left-turn, and
priority-to-right rules. A STOP or YIELD approach yields to an uncontrolled
approach. When both approaches have explicit controls, neither control gives
priority over the other; the default road-priority rules decide the conflict.
Auto uses existing automatic right-of-way behavior and never grants unconditional
priority.

## Geometry and presentation

Sign placement is derived from the incoming lane endpoint tangent and lane
width. This supports straight, curved, angled, one-way, two-lane, and
four-lane approaches without changing road geometry or lane dimensions.
Asymmetric profiles use their actual incoming lanes and signed pavement
boundaries; total road width is not used to infer lane-use movements.
When road insertion splits a signed segment, the sign stays with the resulting
segment that retains its original approach node.

The renderer uses lightweight US STOP octagons, YIELD triangles, lane-use sign
faces, transverse STOP lines, and rows of YIELD shark teeth. The semantic model
is separate from the regional presentation so future regional standards can
be added without changing routing or simulation contracts.

STOP and YIELD markings use the synchronized sign presentation and lane graph.
They are owned by individual signed approaches rather than stored as mutable
network objects. Rebuilding the road geometry or changing the signs therefore
rebuilds the markings without leaving orphan geometry.

Lane-use sign placement is a game-scale advance roadside approximation. It does
not model MUTCD engineering studies for advance distance, sight distance,
visibility, taper, or exact printed sign dimensions. The milestone does not
implement overhead lane-use signs, traffic lights, EU signs, priority-road
signs, or generic object placement.
Automatic urban crosswalks are documented separately in
[`pedestrian-crosswalks.md`](./pedestrian-crosswalks.md).
