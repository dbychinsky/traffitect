# Highways and Speed Limits

Speeds are shown in miles per hour (mph), and signs and markings follow the
practice of the United States.

## Highway

The `highway` road profile is one carriageway for one direction.
A divided highway consists of two of them, side by side.

- It has two lanes and a paved shoulder on each side.
- It has no sidewalks, curbs, crosswalks, or driveways.
  A junction with a highway has no crosswalk on any of its roads.
  A road service depot needs another road for its driveways.
- The left edge line is yellow, the right edge line is white, and the lane line
  is broken white.
- It is always one-way, so the direction buttons in Settings are disabled.
- Its lanes align with those of a wide one-way road, so the two connect directly.

Select "Highway" in the Roads tools on desktop or mobile, and draw it like every
other road.
Traffic drives from the first point to the last one.

`isHighwayProfile` in `src/roads/model.ts` tells whether a profile is a highway.

## Speed limits

Every road segment has one limit for both directions, from 15 to 70 mph in steps
of 5.
Without a limit of its own, a segment uses the default of its profile:

| Road                         | Default |
| ---------------------------- | ------- |
| One-lane and two-lane roads  | 25 mph  |
| Wide one-way and wider roads | 35 mph  |
| Highway                      | 55 mph  |

To change a limit, select "Speed limit" in the Signs tools, choose a value with
`−` and `+`, and click a road.
"Auto" restores the default.
On mobile, the values are behind the settings button, and "Set speed limit"
applies them to the road under the target.
Undo and redo work as for other edits.

A limit is kept when a road is divided, cut, or joined.
Two roads with different limits are not joined after their side road is removed.
[Map files](./map-files.md) save only a limit that differs from the default, so
older files open unchanged.

The lane graph passes the limit to the simulation as `speedLimit` of every lane,
in world units per second.

## Speed limit signs

The signs (R2-1) are derived from the limits and are not saved or placed by hand.
A sign stands on the right side of the traffic after the start of a road:

- where traffic enters at an open road end,
- after a junction where any connected road has another limit.

A sign behind a junction of three or more roads stands 5 units away from its
node, so it is clear of the crosswalks.
On a shorter road it stands closer.

Turning circles have no signs.
A sign moves along the road when another sign or a parking entrance is in the
way.
A road that is too short for the sign has none.

The size follows the road, at the scale of the STOP sign:

| Road                           | Real size  |
| ------------------------------ | ---------- |
| One lane in each direction     | 24 × 30 in |
| Several lanes in one direction | 30 × 36 in |
| Highway                        | 36 × 48 in |

The signs are instanced and have the same
[levels of detail](../architecture/level-of-detail.md) as other signs.

## Sources and game choices

- Markings follow Part 3 of the
  [MUTCD, 11th Edition](https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/part3.pdf):
  yellow left and white right edge lines on one-way roadways, edge lines on
  freeways and expressways, and no edge lines through intersections.
- Sign sizes, steps of 5 mph, and signs at changes and beyond major intersections
  follow Section 2B.13 of the
  [MUTCD, 2009 Edition](https://mutcd.fhwa.dot.gov/htm/2009/part2/part2b.htm).
- 25 mph in residential streets and 55 mph on highways are common values in the
  [speed limit basics](https://highways.dot.gov/safety/speed-management/speed-limit-basics)
  of the Federal Highway Administration.
- The 35 mph default and the equal shoulders of about 6 ft are game choices, not
  taken from a standard.

## Limitations

- The sign "Reduced Speed Limit Ahead" (W3-5), which should announce a reduction
  of more than 10 mph, is not implemented.
- Both directions of a road share one limit.
- A highway meets other roads only at grade.
  Its [weight](./junction-right-of-way.md#1-road-weight) equals that of a two-lane
  road, so its junctions need signs or traffic lights.
- Ramps, acceleration lanes, and bridges are only
  [planned](../development/roadmap.md#highway-stages).
