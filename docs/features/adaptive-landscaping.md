# Adaptive Landscaping

Buildings stay where they are, and the land between them and the roads adapts.
A wider road can take lawns and trees, but not a building, a parking, or the last
way for pedestrians.
The greenery belongs to the streets and blocks of a town rather than to single
buildings, so the edges of sites are not visible.

## Status

Implemented:

- A role for every kind of scenery, which says what a road may do with it.
- Validation of new and [upgraded](./road-editor.md#upgrading) roads against
  buildings, parkings, and road service depots in the editor.
- One ground for the whole map. Sites draw only their asphalt, walks, and curbs.
- Greenery that is calculated from the map and its current roads for every town
  with buildings.

Not implemented:

- Purchase of land and demolition of buildings.
- A display mode that shows the logical bounds of sites.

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
parking of a shop or the yard of the fire station is protected but is not treated
as a wall.

## Road validation

The preview of a road is red, and the road cannot be placed, when its asphalt:

- would cover a building,
- would leave less than one sidewalk width (0.325 units) before a building, or
- would enter a parking or the site of a building.

The lawn and the sidewalk of a residential street count as well: they must not
reach a building or its site.
Plants keep away from the complete land of such a street.

The rules include the [transitions](./road-editor.md#width-transitions) that reach
into the neighbouring roads.
The editor shows the reason.
Only conflicts that the new road causes count, so a map in which an old road
already runs too close to a building stays editable.
Buildings never move, turn, or change their size.

## Ground of a site

`src/scenery/siteGround.ts` describes the land of every larger site:

- **Asphalt** for vehicles.
- **Covered** areas: the building, walks, terraces, and composed beds.
- **Entrances**, where asphalt continues without a curb.
- **Planting** of the site itself: beds, a hedge at the back, shrubs, and young
  trees. `sitePlanting.ts` describes it, the model draws it, and generated
  greenery keeps off it. It does not change the curbs.

Everything else is open ground, also inside the bounds of the site and on the
islands of a parking.
The models draw the same areas and never draw grass.
`createSiteCurbs` places a curb only where asphalt meets open ground.
An object without a described site covers its whole footprint.

## Generated greenery

`resolveLandscape` returns the scenery that the scene draws:

1. Plants and furniture of the map that would stand on asphalt or on a sidewalk
   are left out.
2. `plantRows` composes rows of neighbouring sites that face the same way:
   one clipped hedge midway between two neighbours, a group of plants at both
   ends of each hedge, and a belt of trees and shrubs behind the row.
   A site without neighbours is not a row.
3. `plantStreets` follows the roads near buildings with informal trees and
   shrubs. Distances, setbacks, and gaps vary.
   Shopping streets also have street lamps; homes and grocery stores do not.
4. `plantLawns` plants the lawns between the sidewalk and the shops and services.
   It walks along each front and puts a tree wherever one has room between the
   driveways and the walks, with shrubs only beside a tree.
   The crowns can hang over the edge of a driveway.
   Trees of steps 3 and 4 do not stand before the front of a shop, only near its
   ends; between two shops of a row there are slim birches.
   At the pharmacy, this protects the entrance only.
   The grocery store keeps its approved planting.
5. `plantBlocks` fills the open land in cells of 2 by 2 units with single trees,
   trees with shrubs, shrubs, and copses.
   Smooth noise decides where groups are frequent and where a lawn stays open.
   Land between two sites is planted more often.
   Outside of the blocks only groves continue, and they end 13 units from the last
   building.

Steps 3 and 5 scatter no shrubs on the ground of a row, which step 2 composed.

An item needs free land around it.
It keeps away from asphalt, sidewalks, driveways, walks, buildings, and depots,
and from junctions, so it does not hide crossings.
Without room, it tries a few places nearby and is then left out.

The pattern belongs to places on the map, not to buildings: the same place always
has the same candidate.
A new junction or a removed building does not rearrange plants farther away.
Along a street that becomes wider, trees move back with the sidewalk where they
have room and disappear where they do not.

Generated objects are not part of the map.
They are not saved, and undo, redo, and import restore them from the roads and
the buildings.
The [map file](./map-files.md) format did not change.
They are ordinary scenery kinds, so they are drawn as instanced meshes with
[levels of detail](../architecture/level-of-detail.md).

New Town has about 870 generated objects, about 110 of them pieces of hedge.
A test limits this number.
A map without buildings gets no greenery.
On the development machine, an update takes about 10 ms in New Town. It runs only when roads, depots, or scenery change.

## Add a site

A building without its own ground needs nothing: greenery grows around it.
For a building with a parking, add its areas to `siteGround.ts`, and draw them in
the model with `createSiteAsphalt` and `createSiteCurbs`.
Add its plants to `sitePlanting.ts` and draw them with `createSitePlanting`.
Add its kind to `ROW_KINDS` in `streetRows.ts` when it shares hedges with
neighbours.

## Limitations

- Plants know the ground plan of a site, but not small objects such as lamps or a
  chimney. A crown can touch them.
- The planting of a site is part of its model, so it does not give way to roads.
  It stays inside the ground that roads cannot take.
- Only the commercial street of New Town has rows. Medical center, police, and
  fire station have no planting of their own.
- Saved maps keep their own plants, including the former hedges beside the medical
  center and the police station.
- The rules check the asphalt that is drawn, including the corners of junctions.
  A sidewalk can overlap a small corner of a lawn when two three-lane sides meet.
- Plants and street furniture disappear on the lot and the driveways of a road
  service depot, but the editor does not prevent a depot on a building.

## Code

- `src/scenery/territory.ts` owns roles and conflicts.
- `src/scenery/siteGround.ts` and `localBusinessGround.ts` describe the ground of
  sites; `src/scene/scenery/siteGroundGeometry.ts` draws it.
- `src/scenery/landscape.ts` checks which places are free.
  `streetRows.ts` and `greenery.ts` propose the plants, `usedLand.ts` indexes
  the land in use, and
  `landNoise.ts` provides the repeatable noise.
- `src/scene/groundMaterial.ts` shades the common ground.
- `src/state/roadConstructionValidation.ts` applies the rules to road previews.
- `src/scene/scenery/streetFurniture.ts` draws benches and lamps, and
  `plants/` draws [trees, shrubs, and hedges](./plants.md).
