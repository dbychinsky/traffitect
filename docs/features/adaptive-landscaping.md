# Adaptive Landscaping

Buildings stay where they are, and the land between them and the roads adapts.
A wider road can take lawns and trees, but not a building, a parking, or the last
way for pedestrians.

## Status

Implemented:

- A role for every kind of scenery, which says what a road may do with it.
- Validation of new and [upgraded](./road-editor.md#upgrading) roads against
  buildings, parkings, and road service depots in the editor.
- Landscaping that is calculated from the map and its current roads.
  The [shopping center](./scenarios.md) of New Town and Pine Creek and the
  [small businesses](./small-businesses.md) use it.

Not implemented:

- Purchase of land and demolition of buildings.
- Generated landscaping around other buildings.

## Roles

| Role           | Objects                                           | When a road needs the land                    |
| -------------- | ------------------------------------------------- | --------------------------------------------- |
| Permanent      | Buildings                                         | The road is rejected                          |
| Functional     | Parkings, driveways, footpaths, forecourts, yards | A path or driveway loses its end at the road; |
|                |                                                   | a parking or a yard in use rejects the road   |
| Adaptable      | Trees, shrubs, flower beds, benches, lamps, parks | It gives way                                  |
| Infrastructure | Roadway, curbs, sidewalks                         | Belongs to the road network, not to scenery   |

`getSceneryRole` derives the role from the category of the kind.
A building on a larger site can have separate bounds for the structure, so the
parking of a shop is protected but is not treated as a wall.

## Road validation

The preview of a road is red, and the road cannot be placed, when its asphalt:

- would cover a building,
- would leave less than one sidewalk width (0.325 units) before a building, or
- would enter a parking or the site of a building.

The editor shows the reason.
Only conflicts that the new road causes count, so a map in which an old road
already runs too close to a building stays editable.
Buildings never move, turn, or change their size.

## Generated landscaping

`resolveLandscape` returns the scenery that the scene draws:

1. Plants and furniture of the map that would stand on asphalt or on a sidewalk
   are left out.
2. The land beside landscaped sites is filled with trees, shrubs, and street
   lamps. No benches or flower beds are added; both remain available as scenery
   objects of a map.
   An item that finds no free place at one distance from the building tries the
   others; without any free place it is left out.

Items keep away from asphalt, sidewalks, driveways, footpaths, and buildings.
Trees, shrubs, and lamps also keep away from junctions, so they do not hide
crossings.
All choices depend only on the ID of the building and the number of the place.
The same map therefore always looks the same.

Generated objects are not part of the map.
They are not saved, and undo, redo, and import restore them from the roads and
the buildings.
The [map file](./map-files.md) format did not change.

## Add landscaping to another building

Add its kind to `LANDSCAPED_SITES` in `src/scenery/landscape.ts` with the depth
and the items of each side.
The model of the building must not already have plants outside its footprint.

## Limitations

- The rules check the asphalt that is drawn, including the corners of junctions.
  A sidewalk can overlap a small corner of a lawn when two three-lane sides meet.
- Plants and street furniture disappear on the lot and the driveways of a road
  service depot, but the editor does not prevent a depot on a building.

## Code

- `src/scenery/territory.ts` owns roles and conflicts.
- `src/scenery/landscape.ts` calculates the landscaping.
- `src/state/roadConstructionValidation.ts` applies the rules to road previews.
- `src/scene/scenery/streetFurniture.ts` draws benches, lamps, and flower beds.
