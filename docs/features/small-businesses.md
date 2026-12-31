# Small Businesses

Five single-storey buildings give the main street of a small town its shops.
They share materials, doors, windows, and signs, and differ in their proportions,
roofs, and fronts.

| Kind                | Building                                                       | Spaces |
| ------------------- | -------------------------------------------------------------- | ------ |
| `grocery-store`     | Long and low, flat roof, higher wooden entrance, delivery gate | 13     |
| `pharmacy`          | Hipped roof, corner tower, covered window for pick-up          | 5      |
| `family-restaurant` | Steep roof, stone chimney, wooden porch with tables            | 11     |
| `hardware-store`    | Metal panels, stepped wooden front, fenced timber yard         | 6      |
| Farm Supply         | Metal roof, front parking, equipment display, service yard     | 7      |
| `local-shops`       | Four shops with separate fronts under one roof                 | 6      |

Each kind has two appearances with different colours and names, so a street can
have two of a kind.
Farm Supply is a separate, expanded appearance of the hardware store.
The [asset gallery](./asset-gallery.md) shows both stores.

The Family Diner appearance has shingle courses, gutters, a distinctive sign,
and a deeper furnished porch with two rows of outdoor tables.
The clear space behind the last parking row gives vehicles an approach to its
paved service yard; the parking aisle still ends at a planted curb.
Vehicles use the same street entrance to arrive and depart.
Its exterior planting adapts to road changes.
The Grill House appearance retains its existing site and sign.

Grocery Store has a produce sign and a sheltered row of shopping carts.
At the back, the loading dock with a yellow hatched zone is at one end, and glass
doors with a paved walk for customers from the parking are at the other.
The accessible spaces are beside these doors.
Its 13 parking spaces lie behind the building.
Vehicles reach them by a side driveway and leave by the same street entrance.
Lawns close both ends of the row behind the store.
One lawn runs beside the driveway and around the outer row, with no curbs inside.
Trees and bushes grow in uneven groups.
Fenced waste containers stand at the dead end of the rear aisle.
A crossing, a bench, flower tubs, bollards, and two lamps are on the parking side.
Roadside planting is adaptive and does not add a decorative street lamp.
The loading area and carts are visual scenery, not delivery or shopping systems.

Farm Supply retains the metal-panel store architecture with a detailed roof,
gutters, and a wheat sign.
Its seven front spaces include a wider manoeuvring aisle for pickups.
A tractor, seeder, trailer, and cultivator stand in a row beside the store, each
with a price tag, before a line of pennants.
The display and the yard behind the store are one paved area with a free way
along the back wall.
Goods stand by the back fence: a hay shed with rolled bales, sacks, crates,
boxes, drums, fuel tanks with a pump, stock tanks, tires, wire rolls, posts, and
a forklift.
The equipment and yard are static scenery.

## Paving

Walkways and paths are light concrete slabs with thin joints.
Muted brick pavers lie only before the doors; the grocery store has none.

## Site

- One way leads from the street to the back of each site.
  Most sites have parking beside the building.
  Lawns, a walkway, and a yard for deliveries belong to the site.
- A `station-apron` at the aisle connects the site with the street.
  Without it, the parking is not used.
- The building and the parking are protected, and the land before the site is
  [adaptive landscaping](./adaptive-landscaping.md).
  A site that begins 2.3 units from the middle of a street leaves room for a road
  with three lanes on its side.

## New Town

Eight sites stand along both sides of Main Street, west of the crossing.
Buildings of the same kind have different appearances and do not face each other.
Visitors from the highway park at all of them.

## Pine Creek

A pharmacy stands behind the water tower, and `store-access` leads to its parking.

## Limitations

- The sites get no [emergency calls](./emergency-vehicles.md).
  In tests, ambulances and patrol cars that turned around before the shops
  blocked Main Street.
- The pick-up window, the deliveries, and the timber yard are scenery.
- Farm equipment is a static display and has no agricultural simulation.

## Code

- `src/scenery/localBusinessLayout.ts` holds the sites for the models, the
  traffic, and the rules for new roads.
- `src/scene/scenery/localBusinessGeometry.ts` draws the buildings;
  `localBusinessSite.ts` and `localBusinessParts.ts` beside it draw the ground and
  the shared parts.
