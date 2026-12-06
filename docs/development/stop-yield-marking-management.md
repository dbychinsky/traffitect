# STOP and YIELD Marking Management

## Scope

This milestone extends semantic road-marking configuration with manual control
over STOP lines and YIELD rows (shark's teeth) on incoming junction approaches.
It integrates the tools into the compact HUD Markings catalogue.

Road geometry, lane connectivity, crosswalk management, traffic-sign semantics,
intersection priorities, and the vehicle simulation rules are unchanged.
Traffic lights, new sign types, European standards, lane-use arrows,
longitudinal marking editing, and mid-block STOP or YIELD lines remain out of
scope.

## Semantic configuration model

`RoadMarkingConfiguration` gains an optional `trafficControlMarkings` list.
Each entry is owned by one incoming approach, identified by
`{ nodeId, segmentId }`: every lane of the segment that ends at the junction
node.

| Mode        | Stored fields                          | Meaning                       |
| ----------- | -------------------------------------- | ----------------------------- |
| `automatic` | none, the entry is absent              | The sign produces its marking |
| `disabled`  | `mode`                                 | No marking on the approach    |
| `custom`    | `mode`, `type`, `distanceFromJunction` | Player-placed marking         |

`type` is `stop-line` or `yield-line`.
`distanceFromJunction` is the distance along the incoming lanes from their
junction end to the marking centre line.
No geometry, mesh identifier, or world coordinate is stored, so a custom
marking follows later road changes.

All marking categories are written together by one configuration builder.
Changing STOP or YIELD markings never drops crosswalk overrides or segment
crosswalks.
The builder also fixes an earlier defect: removing the last segment crosswalk
while a junction crosswalk override existed kept the removed crosswalk.

## Effective marking resolution

`resolveTrafficControlMarkings` in
`src/roads/markings/trafficControlMarkings.ts` resolves each approach once:

1. A `disabled` override produces no marking.
2. A `custom` override produces its marking when the approach has no sign or
   the sign produces the same marking type.
3. A `custom` override that contradicts the current sign stays stored but is
   inactive. The sign produces its automatic marking, so a STOP line never
   appears at a YIELD sign or the reverse. Changing the sign back reactivates
   the custom marking.
4. A `custom` override that the current geometry makes invalid stays stored
   and produces no marking until it becomes valid again. It is never moved
   silently.
5. Without an override, a sign produces its automatic marking with the existing
   placement rules.

Only one traffic-control marking exists on an approach.
The result contains the marking geometry, its source (`automatic` or
`custom`), its centre distance, and the stop distance at the upstream paint
edge.

## Placement validation

`evaluateTrafficControlMarkingPlacement` rejects a manual placement with one of
these errors:

| Error                   | Condition                                                   |
| ----------------------- | ----------------------------------------------------------- |
| `outgoing-approach`     | No incoming lane ends at the junction                       |
| `sign-conflict`         | The approach sign produces the other marking type           |
| `marking-conflict`      | A standalone custom marking of the other type exists        |
| `junction-conflict`     | Junction-side edge closer than 4 ft to the lane end         |
| `crosswalk-conflict`    | Closer than 4 ft to the approach crosswalk, or over another |
|                         | crosswalk on the same road                                  |
| `too-far-from-junction` | Beyond the 26 ft range that starts at the minimum setback   |
| `insufficient-space`    | An incoming lane is shorter than the marking needs          |
| `outside-pavement`      | The marking does not fit the incoming lanes                 |

Without a crosswalk the allowed junction-side edge range is 4 to 30 ft from the
lane end, the MUTCD range for stop and yield lines.
With a crosswalk the same range starts 4 ft behind the crosswalk.
The minimum and maximum setback are regional values in
`TrafficControlMarkingPresentation`, not generic constants.

A marking spans every incoming lane at the chosen distance and follows the
local lane tangent, so curved, one-way, two-way, and four-lane approaches use
the same code path.
Asymmetric approaches use only their incoming physical lanes, so the marking
ends at the signed edges of the directional lane groups rather than at an
assumed half-width.

## Sign and marking independence

Signs, markings, and regional presentation stay separate:

- `JunctionCoordinator` receives only traffic signs. Markings never reach it,
  so a standalone STOP line adds no mandatory stop and a standalone YIELD row
  adds no priority rule.
- A STOP sign keeps its full stop when its line is disabled. The vehicle stops
  at the farther of the sign position and the crosswalk, the previous safe
  fallback.
- A YIELD sign keeps yielding when its row is disabled.
- Removing a sign removes its automatic marking. A custom marking on the same
  approach stays as a standalone marking.

A standalone line marks the waiting position of a vehicle that has to wait for
another reason. Future traffic lights can reference the same effective line.

## Ownership and lifecycle

- Road insertion that splits a segment moves the override to the replacement
  segment that keeps the original junction endpoint. The distance from the
  junction is unchanged.
- Partial road removal keeps the segment identifier and its retained endpoint,
  so the override stays valid. Removing the junction end prunes it.
- The shared network pipeline prunes overrides whose node or segment no longer
  exists, and duplicate or invalid entries.
- Undo and redo restore full immutable network snapshots. Each editor click
  that changes the network is one history entry. Picking up a marking to move
  it is not.
- JSON export contains the configuration. Import validates owners, modes,
  types, and positive distances, and rejects duplicates. Older files without
  the field keep automatic behavior.

## Vehicle stopping position integration

`createCrossingStops` reads the same resolution as the renderer.
An approach with an effective STOP or YIELD marking gets a stop at the
upstream paint edge, marked `isControlLine`.
`VehicleSimulation` uses that line for the STOP sign full stop, even when the
line lies closer to the junction than the sign.
A network change that touches only the marking configuration keeps the running
simulation: `VehicleSystem` detects it with
`hasOnlyMarkingConfigurationChanged` and calls
`VehicleSimulation.updateCrossingStops`.
Running vehicles therefore pick up a moved, removed, or restored marking
immediately and are never reset, teleported, or removed because of a marking
edit.
This also applies to crosswalk overrides.
Road and sign edits still rebuild the simulation as before.
Deadlock prevention and recovery are unchanged.

## HUD integration

The Markings catalogue lists Crosswalk, STOP line, and YIELD line, so a marking
type is two clicks away from the workspace.
The contextual settings window of the active marking type offers Place, Move,
Remove, and Auto (restore automatic).
A short message above the actions explains the next step or why the pointer
position is invalid.
The canvas shows a translucent candidate marking where placement is valid and a
red ring where it is not.
Remove, restore, and the first move step highlight the existing marking.

Escape first drops a picked-up marking, then leaves the tool, then closes the
catalogue.
HUD panels keep isolating pointer and wheel input from the canvas.

The settings messages now appear above the action buttons, also for the
crosswalk tool. The bottom-anchored buttons no longer jump when a message
appears.

## Regression coverage

New and extended tests:

- `trafficControlMarkingManagement.test.ts`: automatic STOP and YIELD
  generation, standalone placement, custom movement, disabled persistence across
  regeneration, restoration, sign removal with a custom marking, sign
  replacement, conflicting configurations, crosswalk spacing and overlap,
  junction spacing, multi-lane span, curved approach, outgoing-only one-way
  approach, short approach, split migration, deletion cleanup, crosswalk
  configuration preservation, unchanged lane graph and road geometry, and owner
  validation.
- `junctionCrossingStop.test.ts`: stop behind a moved STOP line, full stop after
  STOP-line removal, no stop at a standalone STOP line, yielding after
  YIELD-row removal, and a stop moved for a running vehicle without a reset.
- `trafficControlMarkingEditing.test.ts`: place, invalid placement, remove and
  restore, wrong-type removal, two-click move, cancelled move, standalone
  removal, undo and redo, and tool switching.
- `devNetworkExport.test.ts`: round trip and invalid entries.
- `EditorHud.test.tsx`: catalogue entries, direct actions, and Escape order.

## Verification

The full Vitest suite, TypeScript checking, ESLint, Prettier, and the
production build passed. The delivery report lists the final test count.

A browser check on the development server loaded a T junction with a STOP sign
through the network JSON import and used real canvas clicks:

- moved the automatic STOP line away from the crosswalk;
- saw the invalid feedback next to the crosswalk;
- removed the STOP line while the sign stayed;
- placed a standalone STOP line on the main road and restored the automatic
  line;
- placed a YIELD row on another approach and ran automatic traffic.

![Move preview](images/marking-018-stop-line-move-preview.jpg)
![Moved STOP line](images/marking-018-stop-line-moved.png)
![Invalid placement next to a crosswalk](images/marking-018-invalid-near-crosswalk.jpg)
![STOP sign without its line](images/marking-018-stop-sign-without-line.jpg)
![Standalone STOP line and Markings catalogue](images/marking-018-standalone-stop-line-catalogue.jpg)
![YIELD row and running traffic](images/marking-018-yield-line-and-traffic.jpg)

Verification limitations:

- Vehicle stop positions were verified by automated simulation tests. The
  browser check only observed traffic passing the standalone line; it did not
  measure stop positions on screen.
- Curved and four-lane manual placement were verified by automated tests only.
- No Playwright suite exists in the repository.

## Known limitations

- One traffic-control marking per approach. A per-lane line is not possible.
- A marking always spans every incoming lane of the approach.
- The 26 ft range behind a crosswalk is an application policy.
- An inactive custom marking that contradicts its sign is not shown in the HUD.
- A vehicle that is already closer to the junction than a newly placed line,
  or already committed to entry, keeps going.

## Manual acceptance checklist

- [ ] Place a STOP line and a YIELD row on approaches without signs.
- [ ] Move an automatic STOP line and confirm the stop position follows it.
- [ ] Try to place a marking on a crosswalk, too close to the junction, and too
      far away, and read the messages.
- [ ] Remove the STOP line of a STOP sign and confirm vehicles still stop.
- [ ] Remove the YIELD row of a YIELD sign and confirm vehicles still yield.
- [ ] Replace a STOP sign that has a custom STOP line with a YIELD sign and
      back.
- [ ] Remove a sign with a custom marking and confirm the marking stays.
- [ ] Split and shorten an approach road with a custom marking.
- [ ] Verify undo, redo, export, and import.
- [ ] Confirm crosswalk overrides survive marking edits.
- [ ] Confirm Escape drops a picked-up marking before leaving the tool.
