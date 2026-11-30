# Junction Traffic Signs

## Scope

The current milestone implements semantic STOP and YIELD signs for the US
regional preset.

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
When road insertion splits a signed segment, the sign stays with the resulting
segment that retains its original approach node.

The renderer uses lightweight US STOP octagons, YIELD triangles, transverse STOP
lines, and rows of YIELD shark teeth. The semantic model is separate from the
regional presentation so future regional standards can be added without
changing routing or simulation contracts.

STOP and YIELD markings use the synchronized sign presentation and lane graph.
They are owned by individual signed approaches rather than stored as mutable
network objects. Rebuilding the road geometry or changing the signs therefore
rebuilds the markings without leaving orphan geometry.

The milestone deliberately does not implement traffic lights, EU signs,
priority-road signs, or generic object placement.
Automatic urban crosswalks are documented separately in
[`pedestrian-crosswalks.md`](./pedestrian-crosswalks.md).
