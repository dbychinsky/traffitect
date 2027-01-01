# Road Markings

This document describes the US road-marking profile: the physical dimensions,
how they map to the scene, which markings are generated, and which markings are
prepared for later rules.
The same US presentation now supports longitudinal markings on all four
asymmetric bidirectional road profiles.
Crosswalk, STOP/YIELD, lane-use arrow, and pavement-word geometry uses the
existing physical lane graph and signed pavement boundaries on those profiles.

## Status

Generated on the road network:

- Lane lines, edge lines, centre lines, and double yellow lines.
- One-way through arrows.
- Highway edge lines between the lanes and the shoulders, see
  [Highways and Speed Limits](highways-and-speed-limits.md).
- STOP lines and YIELD lines (shark's teeth).
- Longitudinal bar crosswalks, see
  [Urban Pedestrian Crosswalks](pedestrian-crosswalks.md).

Player-managed in this milestone:

- Crosswalks at eligible junction road mouths.
- Mid-block crosswalks on eligible urban road segments.
- STOP lines and YIELD lines on incoming junction approaches, see
  [STOP and YIELD Marking Management](../development/stop-yield-marking-management.md).
- Individual centre lines, lane lines, and edge lines on whole segments or
  sections, see
  [Longitudinal Road Marking Management](../development/longitudinal-marking-management.md).
  The US profile permits a dashed, solid and dashed, or double solid yellow
  centre line, a dashed, solid, or double solid white lane line, and a solid
  edge line. Every line can also be removed.
- Lane-use permissions and independently visible pavement arrows on incoming
  junction lanes, see
  [Lane-use Arrows and Movement Restrictions](../development/lane-use-arrows-and-movement-restrictions.md).
- Pavement word messages STOP, STOP AHEAD, YIELD AHEAD, SLOW, and ONLY.
  They are placed on directed lanes and persist as semantic configuration.
  Lane-use signs are derived from effective movement connections, not total
  road width; details are in [Junction Traffic Signs](traffic-signs.md).

The road network can store semantic crosswalk overrides and segment placements.
An absent override preserves automatic generation.
A `custom` override uses the normal eligible crosswalk geometry.
A `disabled` override suppresses automatic geometry for that road mouth.
Segment placements store a stable ID, segment ID, and physical distance along
the segment path.
The configuration stores neither stripe polygons nor world coordinates.

The effective crosswalk layout is resolved once from automatic geometry and
overrides.
Road rendering, longitudinal marking termination, STOP and YIELD markings, and
vehicle crossing stops consume that effective layout.
Segment crossings clip longitudinal paint and do not contribute vehicle
crossing stops.

Prepared, with geometry and tests, but not placed by any rule yet:

- SCHOOL, BUMP, and HUMP word messages.
- Chevron and diagonal crosshatch markings of flush islands, gores, and medians,
  with their channelizing outline.

Recorded as references only:

- Transverse, ladder, and bar pair crosswalks.
- Lane-reduction arrow, yield ahead triangle, preferential lane diamond,
  railroad, bicycle, and accessibility symbols.

`src/roads/markings/pavementMarkingCatalog.ts` lists every entry with its MUTCD
section, its SHS drawing, its placement rule, and this status.

## Scale

The road profiles use a lane width of `0.625` scene units.
The marking profile maps it to a 12 ft reference lane, so one foot is
`0.0521` scene units and one metre is `0.171` scene units.
The 12 ft lane is an application convention, not a MUTCD rule.
`markingFeetToScene` in `src/roads/markings/usMarkingReference.ts` converts all
dimensions, so transverse and longitudinal paint use the same scale.

## Dimensions

The values come from MUTCD Part 3 and the SHS pavement marking drawings.
Where MUTCD gives a range, the table shows the selected value.

| Marking                           | Physical          | Scene units  |
| --------------------------------- | ----------------- | ------------ |
| Normal line width                 | 4 in              | 0.0174       |
| Broken line, dash and gap         | 10 ft and 30 ft   | 0.521, 1.56  |
| Double line, centre spacing       | 8 in              | 0.0347       |
| STOP line width (12–24 in)        | 12 in             | 0.052        |
| YIELD triangle base (12–24 in)    | 18 in             | 0.078        |
| YIELD triangle height             | 1.5 × base        | 0.117        |
| YIELD triangle gap (3–12 in)      | 6 in              | 0.026        |
| STOP or YIELD line to crosswalk   | at least 4 ft     | 0.208        |
| Manual line setback, no crosswalk | 4–30 ft           | 0.208–1.56   |
| Crosswalk depth                   | at least 6 ft     | 0.313        |
| Crosswalk bar and gap             | 18 in and 24 in   | 0.078, 0.104 |
| Through arrow length (SHS 10-10)  | 9.5 ft            | 0.495        |
| Word character height             | 8 ft, at least 6  | 0.417        |
| Word line gap                     | 4–10 × height     | from 1.67    |
| Crosshatch line, below 45 mph     | 8 in (12 in ≥ 45) | 0.0347       |
| Crosshatch angle                  | 30–45 degrees     | 45 default   |
| Crosshatch spacing (application)  | 10 ft             | 0.521        |
| Channelizing line (wide line)     | 8 in              | 0.0347       |

The paint colours are white `#F3F2EB` and yellow `#F2C400`.

## Placement rules

### STOP and YIELD lines

A STOP line or a YIELD row is placed at the sign projection, but at least 4 ft
before the crosswalk of the approach.
Without a crosswalk, it keeps the same 4 ft from the lane end, which stands for
the edge of the intersected road.
The YIELD row uses whole triangles of the selected size, tips towards the
approaching vehicles, centred on the approach.
An approach whose lanes are shorter than the required clearance gets no
marking.

A player can place, move, remove, and restore these markings.
A manual line keeps its junction-side edge 4 to 30 ft from the lane end,
the range MUTCD gives without a marked crosswalk.
With a crosswalk, the same 26 ft range starts 4 ft behind the crosswalk.
The range is an application policy for the crosswalk case, because MUTCD only
sets the minimum there.

Vehicles stop in front of the upstream edge of the paint, including the line
width, so they do not stop on the line.
`createCrossingStops` in `src/scene/roads/mapCrosswalks.ts` derives these
positions from the same markings that are rendered.

### Lane lines at a junction

A dashed lane line turns solid for the last one and a half sedan lengths
(about 1.2 scene units, 24 ft at the marking scale) before a junction, so
vehicles do not change lanes in front of it.
A section so short that the two solid parts meet has a solid lane line only.
Where the approach has a crosswalk and an automatic STOP or YIELD marking, the
lane line also ends at the stop line position, 4 ft before the crosswalk.
A manually placed marking ends the lane line at its junction-side edge.
Without an effective marking, the lane line runs to the crosswalk edge.
Edge lines still run to the crosswalk.
The length is an application value: MUTCD leaves it to engineering
judgment.

Asymmetric profiles derive directional dividers from their lane counts and
place edge lines at the signed pavement boundaries.
Their opposing-direction divider lies beside the reference path, which is the
middle of the pavement.
The same sampled-path, junction-boundary, crosswalk, and traffic-control
clipping pipeline is used as for balanced profiles.
The longitudinal marking editor stores overrides against the existing
profile-aware line identities.

### Width transitions

- Where a lane opens, a dotted line (3 ft long, 9 ft apart) crosses its opening.
  It starts after a third of the taper, because the curb is too close before.
  The dashed line starts where the lane has its full width.
- Where a lane ends, its lane line stops before the taper.
- The edge lines follow the curbs, and the double centre line continues through
  the transition. It moves sideways when one direction takes a lane from the other.
  The lane lines then keep their distance to the edge of the road.

See [Width transitions](./road-editor.md#width-transitions) for the geometry.

### Turn lanes

- A solid line separates a [turn lane](./road-editor.md#turn-lanes) from the next
  lane along its whole queue, and a dotted line crosses its opening.
- A turn lane has its arrow at both ends and the word ONLY between them.
  Without room for the word, one arrow remains.
  The word and the second arrow disappear when the lane gets another movement.
- Double yellow lines enclose the island in front of a left-turn lane, and yellow
  diagonal lines fill it.
- An island in place of a left-turn lane has the same lines and hatching up to the
  crosswalk.
- White dotted lines cross the intersection when its through lanes do not face each
  other.

`src/roads/markings/turnLaneMarkings.ts` creates the lines of the transition, and
`throughLaneGuides.ts` finds the lines across an intersection.

### Crosswalks

A crosswalk has at least three full bars of the selected width.
Bars are not narrowed to fit.
A road that cannot hold three bars, or an approach too short for the 6 ft depth,
gets no crosswalk instead of a crosswalk below the standard.

### Lane-use arrows

`src/roads/markings/pavementSymbolGeometry.ts` builds the arrows as polygons in
metres and places them with a position and a travel direction.

- `through` is traced from SHS 10-10 and keeps the concave shoulders of the
  head.
- `left`, `right`, `through-left`, `through-right`, and `left-right` are
  approximate.
  They reuse the traced head and shaft width on a bent shaft.
  A combined arrow is 3.6 m long, so the turn arm branches below the through
  head.

A design reports its source as `shs-traced` or `approximate`.
MUTCD requires a lane-use arrow to match the permitted movements of the lane.
The current US presentation resolves supported effective movement sets from
the lane graph, including the approximate straight-left-right combination.
Supported arrows are shown for effective incoming-lane movements by default.
Lane Connector edits update those arrows, while a hidden-arrow override remains
hidden.
Arrow symbols are reduced when needed to fit the lane width and a compact
length relative to that width.

### Word messages

`src/roads/markings/pavementWordGeometry.ts` lays out words from the letters A
to Z.

- Characters are elongated along the travel direction, 2.5 times by default.
- A message reads from the bottom up: the first word is nearest to the
  approaching driver.
  The default gap between lines is four character heights, the MUTCD minimum.
- A line wider than `maximumWidth` is compressed across the lane, so its height
  stays the same.

The alphabet is an approximate stroke font, not the SHS pavement alphabet.
`PAVEMENT_WORD_TEMPLATES` in the catalog lists the prepared messages and their
placement rules, for example that a STOP word requires a STOP sign.

The current editor exposes these supported messages:

- `STOP` and `STOP AHEAD` require an effective STOP control on the lane
  approach.
- `YIELD AHEAD` requires an effective YIELD control on the lane approach.
- `SLOW` is a presentation-only warning message.
- `ONLY` requires one effective outgoing lane movement.

Words are stored by template ID, lane direction and index, segment ID, and
distance along the segment.
The generated glyph polygons are never persisted.
Placement avoids junction clearance, crosswalks, traffic-control paint, and
other words.
The word at the pointer is drawn separately, so pointer movement does not rebuild
the markings of the map.

### Island crosshatch

`src/roads/markings/islandMarkingGeometry.ts` fills a simple polygon with
crosshatch lines and outlines it with a channelizing line.

- `chevron` separates flows in the same direction.
  It is white, and the chevron points face the approaching traffic.
- `diagonal` separates opposing flows, in yellow, or marks a shoulder.
  The lines slant away from the traffic in the adjacent lanes; the caller
  selects the side.

Each line is clipped to the island; a square end can extend past the boundary by
half the line width, which the outline covers.
Islands are not part of the road network yet.

## Rendering

Prepared markings use the `pavement-symbol` marking kind of
`src/roads/markings/roadMarkings.ts`.
It holds filled polygons and what they show: a lane-use arrow, a word message,
an island crosshatch, or an island outline.
The road renderer triangulates the polygons into the batched mesh of their
paint colour, like the one-way arrows.
Overlapping polygons of one symbol are allowed.

## Sources

- MUTCD 11th Edition, Part 3:
  <https://mutcd.fhwa.dot.gov/pdfs/11th_Editionr1/part3r1.pdf>
- Standard Highway Signs, pavement markings:
  <https://mutcd.fhwa.dot.gov/SHSe/Pavement.pdf>

## Limitations

- Only the through arrow is traced from an SHS drawing.
  Turn arrows and the alphabet are approximate and must be replaced by SHS
  outlines before they can be called exact.
- The crosshatch section number of the 11th edition was not verified; the
  catalog names the section by its title.
- No rule places turn arrows or islands yet.
- Transition markings through the interior of a junction of three or more roads
  are not implemented.
- A lane that ends has no lane-reduction arrows and no sign.
- SCHOOL, BUMP, and HUMP remain catalog templates without editor or gameplay
  semantics.
- The 12 ft reference lane fixes the scale.
  Wider or narrower lanes do not change the marking size.
