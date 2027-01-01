# Small Businesses

Five single-storey buildings give the main street of a small town its shops.
They share materials, doors, windows, and signs, and differ in their proportions,
roofs, and fronts.

| Kind                | Building                                                       | Spaces |
| ------------------- | -------------------------------------------------------------- | ------ |
| `grocery-store`     | Long and low, flat roof, higher wooden entrance, delivery gate | 13     |
| `pharmacy`          | Hipped-roof storefront, front parking, covered pick-up window  | 6      |
| `family-restaurant` | Steep roof, stone chimney, wooden porch with tables            | 11     |
| `hardware-store`    | Metal panels, stepped wooden front, fenced timber yard         | 6      |
| Farm Supply         | Metal roof, front parking, equipment display, service yard     | 7      |
| `local-shops`       | Four shops with separate fronts under one roof                 | 6      |

Each kind has two appearances with different colours and names, so a street can
have two of a kind.
Farm Supply is a separate, expanded appearance of the hardware store.
The [asset gallery](./asset-gallery.md) shows both stores.

The pharmacy has a direct driveway from the street into its front parking.
The parking starts at the same line as the other sites, so the street can still
become wider.
Its larger entrance sign pairs `PHARMACY` with a red `RX` mark and a green cross.

The Family Diner appearance has shingle courses, gutters, a distinctive sign,
and a deeper furnished porch with two rows of outdoor tables.
Its porch roof slopes to the street and has a light fascia and a string of
lamps.
The gable above the door has barge boards, a finial, and a round window.
The open space behind the last parking row connects the aisle to its compact
paved service yard without a dividing curb.
Vehicles use the same street entrance to arrive and depart.
The Grill House appearance retains its existing sign and a yard along the whole
back wall.

Grocery Store has a produce sign and a sheltered row of shopping carts.
At the back, the loading dock with a yellow hatched zone is at one end, and glass
doors with a paved walk for customers from the parking are at the other.
The accessible spaces are beside these doors.
Its 13 parking spaces lie behind the building.
Vehicles reach them by a side driveway and leave by the same street entrance.
Shrubs and young trees stand at both ends of the row behind the store, beside
the driveway, and around the outer row, and a hedge closes the back.
Fenced waste containers stand at the dead end of the rear aisle.
A crossing, a bench, flower tubs, bollards, and two lamps are on the parking side.
Roadside planting is adaptive and does not add a decorative street lamp.
The loading area and carts are visual scenery, not delivery or shopping systems.

Local shops have awnings of painted metal with standing seams, and each window
shows the goods of its shop: washing machines, flowers, chairs, or bread.
Light boards, a barber pole, tall planters, and a flower box tell the fronts apart.
`localShopDetails.ts` contains these parts; the small ones appear only near the
camera.
The hardware store and the pharmacy use the same awnings and planters.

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
The path to the street is as wide as the footpath that it continues.

## Site

- One way leads from the street to the back of each site.
  Most sites have parking beside the building.
  A walkway and a yard for deliveries belong to the site.
  The rest is the common ground of the map with the
  [greenery of the town](./adaptive-landscaping.md).
  A curb runs only between asphalt and open ground.
- Each site has beds with shrubs before its front, low shrubs at the ends of its
  parking rows, and a hedge at the back.
- A `station-apron` at the aisle connects the site with the street.
  Without it, the parking is not used.
- The building and the parking are protected, and the land before the site is
  [adaptive landscaping](./adaptive-landscaping.md).
  A site that begins 2.3 units from the middle of a street leaves room for a road
  with three lanes on its side.

## New Town

Eight sites stand close together along both sides of Main Street, west of the
crossing. Neighbours share a hedge, and belts of trees close the back of both
rows.
Buildings of the same kind have different appearances and do not face each other.
Visitors from the highway park at all of them.

## Limitations

- The sites get no [emergency calls](./emergency-vehicles.md).
  In tests, ambulances and patrol cars that turned around before the shops
  blocked Main Street.
- The pick-up window, the deliveries, and the timber yard are scenery.
- Farm equipment is a static display and has no agricultural simulation.

## Code

- `src/scenery/localBusinessLayout.ts` holds the sites for the models, the
  traffic, and the rules for new roads.
- `src/scenery/localBusinessGround.ts` derives the asphalt, walks, and yards.
- `src/scene/scenery/localBusinessGeometry.ts` draws the buildings;
  `localBusinessSite.ts` and `localBusinessParts.ts` beside it draw the ground and
  the shared parts.
