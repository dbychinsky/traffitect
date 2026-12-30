# Junction Traffic Signs

## Scope

The current implementation includes semantic STOP and YIELD signs and
automatically derived US lane-use control signs (R3-8 and eligible R3-7).
Speed limit signs are described in
[Highways and Speed Limits](./highways-and-speed-limits.md#speed-limit-signs).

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

R3-8 lane panels follow the generated driver lane order. Turn arrows are curved;
combined movements share a stem and do not receive an `ONLY` legend. A lane
with one permitted movement receives `ONLY`. The roadside R3-7 face uses its
mandatory turn arrow and lane-turn legend. Standalone R3-5, R3-5a, and R3-6
faces are not generated because those designs are overhead signs, and this
prototype does not model overhead sign supports.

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

The renderer uses lightweight US STOP octagons, YIELD triangles, rounded,
double-bordered lane-use sign faces, transverse STOP lines, and rows of YIELD
shark teeth. The semantic model is separate from the regional presentation so
future regional standards can be added without changing routing or simulation
contracts.

STOP, YIELD, and pedestrian crossing signs are instanced.
Their text exists only near the camera, and distant signs grow slightly to stay
readable; see [Level of Detail](../architecture/level-of-detail.md).

All texts in the scene use `SceneText` (`src/scene/text/`) with a local copy of
Noto Sans Regular, so they need no network.
The font is under the SIL Open Font License (`OFL.txt`) and has only Latin
letters. For any other character, the text library asks a public server.

Roadside sign assemblies use a shared visual scale of `0.3` relative to the
original scene geometry. At this scale, STOP/YIELD faces are about `0.162`
world units across and their poles are `0.426` units high and `0.015` units in
diameter. Pedestrian warning faces are `0.18` units across, with supplementary
plates about `0.126 × 0.054` units. R3-7 boards are about `0.282 × 0.345`
units. R3-8 boards are about `0.27 × 0.222` units for two lanes and
`0.39 × 0.222` units for three lanes. Lane-use poles are `0.486` units high.
The common scale includes face borders, text, arrows, poles, and vertical
offsets; it does not change traffic signal dimensions.

Traffic sign placement uses the rendered assembly bounds plus a `0.06` world
unit clearance. When a preferred approach position conflicts with another
STOP/YIELD assembly, placement searches upstream along the same lane in
`0.25` unit increments, up to `2` units farther from the junction. Pedestrian
sign assemblies use the same deterministic upstream search to clear STOP/YIELD
signs and other pedestrian assemblies. Lane-use signs search upstream from
their normal `4` unit advance position in `0.5` unit increments, up to `3`
additional units, while retaining their roadside and approach orientation.
Their posts are placed near the outer edge of the sidewalk rather than beyond
it. R3-7 faces use a taller board so the three-line mandatory-movement legend
fits within the inset border.
Signal support placement continues to treat all rendered sign positions as
obstacles.

If a constrained or very short approach has no collision-free alternative, the
semantic traffic-control sign is retained at its preferred position rather
than removed. Lane-use sign placement reports a diagnostic when no safe
alternative is available.

STOP and YIELD markings use the synchronized sign presentation and lane graph.
They are owned by individual signed approaches rather than stored as mutable
network objects. Rebuilding the road geometry or changing the signs therefore
rebuilds the markings without leaving orphan geometry.

Lane-use sign placement is a game-scale advance roadside approximation. It does
not model MUTCD engineering studies for advance distance, sight distance,
visibility, taper, or exact printed sign dimensions. The milestone does not
implement overhead lane-use signs, traffic lights, EU signs, priority-road
signs, or generic object placement.

## MUTCD references

The lane-use sign presentation follows the applicable sign families and
movement rules in the [MUTCD 11th Edition with Revision 1, Figures 2B-4 and
2B-5 and Sections 2B.27-2B.30](https://mutcd.fhwa.dot.gov/pdfs/11th_Editionr1/mutcd11theditionr1.pdf).
FHWA identifies the MUTCD as public domain and requests attribution when
referencing its material in its [MUTCD FAQ](https://mutcd.fhwa.dot.gov/knowledge/faqs/faq_general.htm).
The game uses newly constructed Three.js geometry based on these standards and
does not bundle or redistribute FHWA vector files.
The [FHWA 2024 Standard Highway Signs phased-release page](https://mutcd.fhwa.dot.gov/kno-shs_2024-release-status/index.htm)
provides the sign design details; it states that the releases are to be used
with the 2004 SHS and 2012 Supplement until the complete 2024 SHS is published.

The lane-use renderer comparison uses the asymmetric three-arm intersection:
[before](./screenshots/traffic-sign-scale/before-asymmetric-lane-use.png) and
[after](./screenshots/traffic-sign-scale/after-asymmetric-lane-use.png).
Automatic urban crosswalks are documented separately in
[`pedestrian-crosswalks.md`](./pedestrian-crosswalks.md).

Representative visual comparisons are stored in
[`screenshots/traffic-sign-scale/`](./screenshots/traffic-sign-scale/):

- Asymmetric STOP: [before](./screenshots/traffic-sign-scale/before-asymmetric-stop.png)
  and [after](./screenshots/traffic-sign-scale/after-asymmetric-stop.png).
- Asymmetric YIELD: [before](./screenshots/traffic-sign-scale/before-asymmetric-yield.png)
  and [after](./screenshots/traffic-sign-scale/after-asymmetric-yield.png).
- Four-way signalized intersection: [before](./screenshots/traffic-sign-scale/before-signalized-four-way.png)
  and [after](./screenshots/traffic-sign-scale/after-signalized-four-way.png).
- Four-way signalized intersection, top-down view: [before](./screenshots/traffic-sign-scale/before-signalized-four-way-top-down.png)
  and [after](./screenshots/traffic-sign-scale/after-signalized-four-way-top-down.png).
