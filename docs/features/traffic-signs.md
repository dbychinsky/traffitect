# Junction Traffic Signs

## Scope

The current milestone implements semantic STOP and YIELD signs for the US
regional preset.

Signs are associated with an incoming road approach identified by its junction
node and road segment. They are not attached to individual lanes.

The editor exposes three modes in the Road tools panel:

- `Place STOP sign`
- `Place YIELD sign`
- `Remove traffic sign`

The pointer selects a valid approach from the generated lane graph. A second
sign on the same approach replaces the existing sign instead of creating a
duplicate. Sign changes participate in the road editor undo and redo history.

## Traffic behavior

STOP signs require a vehicle to stop before entering the junction. The vehicle
keeps a per-connection completion state so the mandatory stop is not restarted
on every fixed simulation step. The completion check accepts the vehicle's
safe following gap around the geometric sign position, because the motion
planner stops the vehicle center before the sign position.

The completion state is independent from junction admission. It remains latched
while the vehicle waits for conflicting traffic and resets after the vehicle
leaves the connection.

YIELD signs wait for conflicting priority traffic. They do not block movements
that have no geometric conflict.

The sign-control rule runs before road-weight, left-turn, and priority-to-right
rules. Uncontrolled junctions preserve their existing behavior.

## Geometry and presentation

Sign placement is derived from the incoming lane endpoint tangent and lane
width. This supports straight, curved, angled, one-way, two-lane, and
four-lane approaches without changing road geometry or lane dimensions.

The renderer uses lightweight US STOP octagons and YIELD triangles. The
semantic model is separate from the regional presentation so future regional
standards can be added without changing routing or simulation contracts.

The milestone deliberately does not implement stop-line markings, crosswalks,
traffic lights, EU signs, priority-road signs, or generic object placement.
