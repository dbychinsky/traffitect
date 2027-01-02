# Visual Style — Stylized Architectural Miniature

This document defines the look of the 3D scene.
Follow it for every new model, material, and light.

**Main principle: realistic roads in a stylized miniature world.**
Roads, markings, signs, and signals stay close to reality because the player
reads them.
Everything around them looks like a carefully made scale model that is pleasant
to watch.

Voxel Tycoon and Tiny Glade are references for the mood, not sources to copy.
The identity of Traffitect is a sage meadow, warm concrete, brick and plaster
shops with calm graphite roofs, and an orange road service.

![Before and after: district](./images/visual-style-district.jpg)

## Rules

1. **Silhouette first.**
   The camera looks from above, so the roof and the outline must identify an
   object.
   Add small details only after the shape reads from the default camera height.
2. **Soft edges.**
   Use softened blocks and sloped hulls.
   Sharp boxes are only for parts too small to show an edge.
3. **Matte surfaces.**
   No metalness, gloss, or reflections.
   Without an environment map, metal renders black.
   Ordinary vehicles are the only exception: their paint is satin, and their
   glass reflects a simple sky.
4. **Calm surroundings, clear accents.**
   Large areas are muted.
   Saturated colour belongs to vehicles, the road service, and information.
5. **Light tells the volume.**
   One warm sun, one soft sky, and one shadow map.
   No post-processing.
6. **Real size.**
   Style never changes a lane, a footprint, or the registered size of a vehicle.
   One scene unit is about 5.85 m.

## Palette

Colours are tokens in `src/shared/theme/colors.ts`.
The meadow, the asphalt, and the sidewalk get their colour from `sceneLook.ts`.
Do not write colours in components.

| Area             | Direction                               | Tokens                                   |
| ---------------- | --------------------------------------- | ---------------------------------------- |
| Ground, lawns    | One muted sage meadow, broad patches    | `surfaces.ground`                        |
| Plants           | Related olive greens, darker conifers   | `leaf*`, `bark*`                         |
| Blossoms         | Cream and dusty pink on a few shrubs    | `blossom*`                               |
| Asphalt          | Neutral mid-grey, slightly cool         | `surfaces.asphalt`                       |
| Sidewalk, curb   | Warm light concrete                     | `roadSidewalk*`, `roadCurb*`             |
| Paths, walkways  | Light concrete close to the sidewalk    | `sceneryWalk*`                           |
| Shop walls       | Brick, warm plaster, muted panels       | `sceneryBrick`, `sceneryPlaster`         |
| Roofs, frames    | Graphite, never black                   | `sceneryRoof*`, `sceneryFrame`           |
| Shop windows     | Muted blue-green with visible goods     | `sceneryGlass*`                          |
| Depot            | Cream walls, teal roofs, orange accents | `depot*`                                 |
| Road service     | Orange and cream                        | `depotAccent`, `serviceVehicle*`         |
| Ordinary traffic | Twelve muted paints                     | `vehiclePaintColors`                     |
| Glass, tyres     | Blue slate and soft charcoal, not black | `vehicleGlass`, `vehicleTyre`            |
| Editor previews  | Mint is valid, red is invalid           | `roadPreviewValid`, `roadPreviewInvalid` |

- Orange belongs to the road service.
  Ordinary vehicles never use it.
- Editor colours must stand out from the green ground.
  Valid previews are therefore mint and not green.
- Do not use pure black or pure white for objects.

## Light and Materials

`SceneLighting` contains the only lights of the game scene.

- The look Balanced Miniature is the approved main style of the game.
  Do not change the global light, exposure, or colour grading without approval.
- `sceneLook.ts` keeps the light, the exposure, the tone mapping, and the colours of
  the largest surfaces together, because they only work as a set.
- The sun is at least 1.8 times as strong as the sky.
  With equal strengths a shadow is only twice as dark as the light, and the scene
  looks flat and gray.
- Tone mapping changes a colour token on the screen: Khronos Neutral makes dark and
  saturated colours deeper. Judge a colour in the game, not in the token.
- `GroundOcclusionMap` renders the scenery once from above into a soft map.
  The ground and paved surfaces read it as contact shade beside buildings and plants.
- The shadow area follows the camera (`shadowView.ts`) and moves in whole texels,
  which keeps static shadows still.
  The shadow map has 2048 pixels, or 1024 on touch devices, and half of that when
  the whole map is visible.
- Vehicles, buildings, equipment, poles, and signs cast shadows.
  Roads, curbs, and markings only receive them, or ignore them.
- Markings, sign faces, and signal lenses use unlit materials.
  A shadow must never hide them.

Models use `miniatureMaterial`: matte, with vertex colours.
Ordinary vehicles use `vehicleBodyMaterial.ts` instead.
`surfaceShading.ts` adds fine structure in the shader: brick courses, wood fibres,
stains on concrete and roofs, and noise on asphalt, paving, and grass.
`surfaceKinds.ts` finds the material of a part by its colour token.
Asphalt uses only the colour of its scanned texture, without relief or gloss.
The ground has a small generated texture in two layers of different size.
Prefer vertex colours to a new texture.

## Building a Model

Use `src/scene/models/modelParts.ts`:

| Part                 | Use                                                |
| -------------------- | -------------------------------------------------- |
| `block`              | Default body with softened edges                   |
| `hull`               | Cabins, bonnets, and roofs that become narrower    |
| `cylinder`, `wheels` | Tanks, drums, posts, and tyres with light hubs     |
| `blob`               | Heaps of material and other round shapes           |
| `box`                | Tiny details                                       |
| `assembleModel`      | Merges the parts and darkens the base of the model |

- Build plants with `plantGeometry.ts` and `plantMaterial`.
  [Plants](../features/plants.md) describes their style.
- The front faces positive x, and the origin is on the ground.
- Build a model with `createLodModel`, which creates its three
  [levels of detail](../architecture/level-of-detail.md) from the same parts.
  Each level is one geometry that all instances share.
- Budget: 9,000 triangles for an ordinary or a service vehicle near the camera.
  An ordinary vehicle has up to 1,300 at a distance, and up to 160 on an overview.
- The service car and the cabs of the service trucks use the bodies of
  [ordinary vehicles](#ordinary-vehicles) in fixed orange and cream.
  Only their equipment and the road roller consist of the block parts above.
- Give each machine one exaggerated feature: the sand in the dump truck, the
  drums and canopy of the roller, the tanks and arrow board of the line marker,
  the boom of the aerial platform, and the ladder on the service car.

### Ordinary Vehicles

Ordinary vehicles are Stylized Mid Poly models of current cars, without real
brands.
They should look like quality scale models, not like plastic blanks.
They do not use the block parts above.

![Body styles](./images/visual-style-body-styles.jpg)

| Vehicle type | Body styles          | Recognised by                                    |
| ------------ | -------------------- | ------------------------------------------------ |
| Hatchback    | Hatchback, crossover | Short tail; high body, dark cladding, roof rails |
| Sedan        | Sedan, classic sedan | Boot and arched roof; flat ends, chrome bumpers  |
| Minivan      | Van, pickup          | Tall closed body, short nose; open covered bed   |
| Coupe        | Coupe                | Very low roof, long nose, spoiler                |
| Bus          | Bus                  | Long body with a band of large windows           |
| Truck        | Truck                | Cab with a separate box                          |

- `vehicleBodyStyles.ts` describes a body as cross-sections from the nose to the
  tail.
  Change proportions there.
- `vehicleBodyShell.ts` turns the sections into one smooth surface with open
  wheel arches.
  The mesh and all details use the same surface functions.
- `vehicleBodyDetails.ts` places the details on this surface: door seams,
  handles, window frames, grilles, air intakes, lamps, plates, and wipers.
  `vehicleWheelGeometry.ts` creates the tyres and a rim design for each style.
- `vehicleFaces.ts` gives every style a face: the bumper, the grille, the
  headlights, the plate, and the tail lamps.
  `vehicleFaceDetails.ts` draws it, and the lit lamps follow the same areas.
  No two ordinary styles may share the same front; a test checks this.
- Every style needs its own details: a glass roof and rails for the crossover, a
  spoiler for the hatchback, a boot lid and bright trim for the sedan, and roof
  ribs, pressed panels, and rear doors for the van.
  The coupe has a low roof and a spoiler, the bus has large windows on all sides,
  and the truck has a cab and a separate box with sharp edges.
- `vehicleBodyFinishes.ts` defines the finishes: satin paint, glossy glass,
  bright metal, matte plastic, and matte rubber.
  The gloss is a vertex attribute, so all finishes share one material.
- Seams keep a hint of the paint.
  Do not outline a body with black lines.
- A soft contact shadow lies below each vehicle.
- Lit lamps have the shape of the unlit lamps and stay visible from above.

Each style has three levels of detail:

| Level     | Used for                                                | Contents                                         |
| --------- | ------------------------------------------------------- | ------------------------------------------------ |
| `near`    | Up to 100 nearest vehicles, longer than about 50 pixels | All details                                      |
| `far`     | Smaller vehicles, and the shadows of detailed ones      | Shape, glass, lamps, cladding, rails, glass roof |
| `minimal` | Vehicles shorter than about 17 pixels                   | Silhouette, glass, wheels, and lamps             |

Thin seams would flicker at a distance, so the `far` level must not contain them.
A detail that identifies a style from a medium distance belongs to both levels.

Bodies are instanced: a detail must become a part of the shared geometry and must
never add a draw call.

- A style never exceeds the registered length and width.
  The visual height differs: about 0.21 for the sedan, 0.23 for the hatchback,
  0.25 for the crossover, 0.30 for the van, 0.18 for the coupe, 0.50 for the bus,
  and 0.51 for the truck, measured from the road.
  The classic sedan has 0.21, and the pickup has 0.27.
  Every vehicle must fit below the signal heads.
- The style and the paint follow from the vehicle id.
  They have no meaning for the simulation.

## Buildings and Surroundings

`src/scene/scenery/` contains the models of the
[scenery](../features/map-files.md#scenery).

- Silhouette and roof identify a building from above: gables for homes, flat
  roofs with a parapet for shops, long ribbed roofs for warehouses, and a
  saw-tooth roof with chimneys for the factory.
- The detached house has twelve variants; see [houses](#houses).
- Terracotta roofs are muted, so that orange stays with the road service.
- A model stays inside the bounds of its kind in `SCENERY_KINDS`; a test checks
  this.
- Flat ground lies below the road surface, so a road always covers it.
- All objects with the same kind and variant are one instanced mesh.
- Set a house back from the sidewalk, and vary trees by kind, size, and
  distance.
- Commercial buildings share technical components, materials, and construction
  rules, but each business needs an identity that fits its purpose.
  Do not repeat an entire site layout or the same arrangement of parking, trees,
  lamps, signs, and decorative objects across different businesses.
  Preserve road clearance and adaptive landscaping when varying a site.

## Houses

The first four variants are two shapes in two colour schemes each: two storeys
and one storey, with an attached garage on the left.
Eight more variants are separate architectures.

| House                 | Silhouette and roof                            | Facade        | Garage           |
| --------------------- | ---------------------------------------------- | ------------- | ---------------- |
| American Foursquare   | Compact cube, hipped roof with a dormer, porch | Muted mustard | Detached, behind |
| Tudor Revival         | Steep asymmetric gables, brick and half-timber | Brick, cream  | Attached, right  |
| Modern Ranch          | Long single storey, low roof                   | Taupe         | Attached, right  |
| Victorian             | Two storeys, turret, bay, deep veranda         | Dusty blue    | None, long drive |
| Small Brick           | Small single gable                             | Red brick     | None, long drive |
| Contemporary Suburban | Flat roofs at three heights, large glazing     | Warm white    | Attached, left   |
| Manufactured Home     | Narrow single storey, end to the street        | Light siding  | None, long drive |
| Traditional Two-Story | Symmetric two storeys, dormer-free side gables | Terracotta    | Attached, right  |

Roofs are graphite, grey, brown, or terracotta.
`detachedHouseLayout.ts` contains the lot, the parts, and the room for two cars
of every variant.
`neighbourhoodHouseGeometry.ts` builds the eight separate architectures,
`houseParts.ts` holds the parts that all houses share, and
`houseYardExtras.ts` the objects of the yards.

Every house is finished on all four sides and has its own yard: a patio or a
deck, and some of a pool, a playground, a shed, vegetable beds, a grill, and
garden furniture.
Flags, bicycles, a basketball hoop, bins, and parked cars appear on some lots
only.
Six of the eight newer lots have a mature tree beside the young ones, each at
another place of the lot.
The eight newer lots keep their fronts free of street and block trees, so that
the facade can be seen.

A full model has 12,100 to 19,500 triangles.
All houses with the same variant are one instanced mesh, and the levels of
detail apply to them as to other buildings.

![Maple Street](./images/residential-street.jpg)
![Houses of the newer street](./images/residential-houses.jpg)
![Back yards of the newer street](./images/residential-yards.jpg)
![Both residential streets](./images/residential-streets.jpg)

## City Environment

A town is one continuous environment, not a set of dioramas.
Judge it from the height of a whole block and of the whole map.
A model that looks complete in the asset gallery can still look wrong in a town.

- **One ground.**
  `GroundSurface` is the only grass of the scene.
  A model never draws a lawn, a green base, or a grass colour of its own; it
  leaves the ground open instead, also on the islands of a parking.
  Shades of the ground belong to the map and ignore the edges of sites.
- **No ruled site edges.**
  Nothing draws the bounds of a site: no curb, green base, or change of colour.
  Neighbours on a street share one clipped hedge, with a group of plants at each
  end; never two hedges side by side.
  A fence is right only around goods or machines.
- **Curbs have a function.**
  They separate asphalt from open ground, and paving from a bed of soil.
  `createSiteCurbs` finds these edges, so do not place curbs around a site by hand.
  A lawn beside a lawn or beside a walk has no curb.
- **A dense street.**
  Neighbouring commercial sites on an authored map leave about one unit between
  their ground in use.
  A site begins where the sidewalk of the widest street ends, 0.1 units behind it.
  Sites beside a right-turn lane stand up to 0.3 units farther back, so both turn
  lanes of a four-lane street fit.
  Driveways keep their place at the road when a site moves, because vehicles wait
  there for a gap in the traffic.
- **Every building keeps its own planting.**
  Beds with clipped shrubs before the front, shrubs and young trees at the ends
  of parking rows, and a hedge at the back are part of the site.
- **The town grows the rest.**
  [Adaptive landscaping](../features/adaptive-landscaping.md) plants the hedges
  between neighbours, a belt of trees behind a row, informal trees along streets,
  groups between buildings, and groves that become rare in the meadow.
- **Groups, not scattered singles.**
  Mix sizes and kinds, and let neighbouring trees share a kind.
  A gap between buildings gets a composed group, and the open meadow stays open.
  More trees do not repair a wide gap or a visible site edge.
- **Continuous walks.**
  Sidewalks, footpaths, garden paths, and walkways are light concrete and meet
  without a gap, from the street to the door.
  Brick is a local accent.

## Checklist for Visual Changes

1. Compare the scene from the far, default, and closest camera, and on a phone
   viewport.
   For scenery, also compare a whole block and the whole map, and look for edges
   of sites that show.
2. Check markings, signs, and signals in the light and in a shadow.
3. Check valid and invalid editor previews on the ground.
4. Compare the frame rate and draw calls with the previous version.

## Before and After

| View             | Comparison                                                      |
| ---------------- | --------------------------------------------------------------- |
| Default camera   | ![Overview](./images/visual-style-overview.jpg)                 |
| Depot            | ![Depot](./images/visual-style-depot.jpg)                       |
| Service vehicles | ![Service vehicles](./images/visual-style-service-vehicles.jpg) |
| Traffic          | ![Traffic](./images/visual-style-traffic.jpg)                   |
| Traffic lights   | ![Traffic lights](./images/visual-style-traffic-lights.jpg)     |
| Phone viewport   | ![Phone viewport](./images/visual-style-mobile.jpg)             |

## Art Direction Slice

The first slice of this direction covers the commercial block with Local shops, the
hardware store, and the pharmacy.
Only these buildings got new geometry.
The light, the ground, the asphalt, the plants, and shared colours changed for the
whole game, because all models use them.

Decisions:

- The approved look is Balanced Miniature: a warm sun, a neutral sky, olive grass,
  and neutral asphalt.
  `sceneLook.ts` contains its values.
- The first version looked gray and flat, because the sky was as strong as the sun and
  surfaces had no structure or contact shade.
- Crowns are masses of small leaves on visible branches.
- Maps show summer, so no tree competes with a shop front.
- Roofs and window frames are graphite, so their edges stay readable.
- Surfaces differ by colour, shape, and fine structure, never by gloss.

| View   | Before and after                                  |
| ------ | ------------------------------------------------- |
| Shops  | ![Shops](./images/art-direction-shops.jpg)        |
| Close  | ![Close view](./images/art-direction-close.jpg)   |
| Normal | ![Normal view](./images/art-direction-normal.jpg) |
| Far    | ![Far view](./images/art-direction-far.jpg)       |

Median frame times without traffic and without a frame rate limit, compared on
2027-01-02 with commit `7c5acfd`, the first version of this slice.
Development build, GeForce GT 730, 1850 by 900 pixels, both versions in turns:

| View   | Pixel ratio 1, ms | Pixel ratio 1.5, ms | Draw calls | Triangles, thousands |
| ------ | ----------------- | ------------------- | ---------- | -------------------- |
| Close  | 10.1 → 10.2       | 17.1 → 17.1         | 104 → 104  | 270 → 259            |
| Normal | 10.9 → 11.7       | 17.6 → 18.7         | 168 → 168  | 359 → 367            |
| Far    | 8.1 → 9.1         | 12.9 → 14.2         | 188 → 188  | 189 → 186            |

Buildings and plants are drawn before the ground and the roads, which saves the
shading of covered pixels.
Plants do not read the shadow map, because their crowns overlap many times.
The number of pixels limits the frame rate on this graphics card.

## Reference Building: Grocery

The grocery store sets the level of detail and finish for further commercial
buildings.
It is approved and does not change without a request.
Its site, position, parking, driveway, and street reserve did not change.

Rules that it demonstrates:

- **One clear idea for the outline.**
  A low brick hall carries a wooden gable at each entrance, so both doors are
  visible from above.
- **Each material has its own job.**
  Brick carries, stone protects edges and the foot of a wall, wood marks entrances,
  and metal covers.
- **Depth before decoration.**
  Piers, sills, a cornice, and awnings cast real shadows.
- **Windows show a shop.**
  Packages, produce, and a warm line of light are tinted with the glass colour.
- **Small things form groups.**
  Produce, carts, flowers, and benches stand together and leave the walks clear.
- **Plants in layers.**
  Grown trees, shrubs, and low flowers stand on the common meadow.

| View           | Before and after                           |
| -------------- | ------------------------------------------ |
| Far            | ![Far](./images/grocery-far.jpg)           |
| Normal         | ![Normal](./images/grocery-normal.jpg)     |
| Close, parking | ![Close](./images/grocery-close.jpg)       |
| Close, street  | ![Street](./images/grocery-street.jpg)     |
| Entrance       | ![Entrance](./images/grocery-entrance.jpg) |
| Asset gallery  | ![Gallery](./images/grocery-gallery.jpg)   |

Median frame times on 2027-01-02 without traffic and without a frame rate limit,
compared with commit `59b4519`.
Development build, GeForce GT 730, 1850 by 900 pixels, pixel ratio 1.
The two versions were measured one after the other, not in turns, so differences
below about 1 ms are not significant:

| View           | Frame time, ms | Draw calls | Triangles, thousands |
| -------------- | -------------- | ---------- | -------------------- |
| Far            | 11.7 → 11.8    | 159 → 159  | 371 → 399            |
| Normal         | 11.3 → 11.9    | 114 → 114  | 255 → 288            |
| Close, parking | 11.3 → 12.5    | 104 → 104  | 185 → 217            |
| Close, street  | 10.2 → 11.0    | 95 → 95    | 179 → 210            |
| Entrance       | 10.1 → 11.2    | 78 → 79    | 123 → 157            |

The model with its plants has 43,668, 10,974, and 3,898 triangles at its three
levels of detail; before, it had 18,880, 6,398, and 2,356.

## Commercial Buildings

All other commercial buildings of New Town follow the level of the grocery store.
They await visual approval.
Sites, parking, driveways, walks, and the street reserve did not change, and
neither did the light or the plant models.

Each building has one idea of its own:

| Building        | Outline and material                                        | Signs of its purpose                                |
| --------------- | ----------------------------------------------------------- | --------------------------------------------------- |
| Family Diner    | Light cottage, steep shingle roof with dormers              | Burger sign, porch with tables, lamps, a menu board |
| Grill House     | Wooden lodge, seamed metal roof, stone chimney              | Flame sign, porch with tables                       |
| Pharmacy        | Light plaster, hipped roofs, corner pavilion                | Green cross, show globes, medicine on shelves       |
| Hardware        | Metal panels and roof, tall wooden front                    | Crossed tools, lumber, pipes, bricks, paint, ladder |
| Farm Supply     | Red barn, gambrel roof, white crossed doors                 | Wheat sign, machines on sale, hay, sacks, and tires |
| Laundry         | White steps, teal awning                                    | Washing machines behind the glass, a laundry cart   |
| Florist         | Sage gable, scalloped pink awning                           | Flowers in the window, on stands, and in buckets    |
| Barber          | Dark wooden front, flat cornice                             | Striped poles, red chairs before mirrors, scissors  |
| Bakery          | Brick arch and chimney, round straw-coloured awning         | Bread on shelves, golden bread signs                |
| Shopping center | Five different houses in one row, clock gable in the middle | A cup, a book, a note, a toy block, and a jacket    |

Shared rules:

- **The sign repeats a picture.**
  The picture tells the purpose where the name is too small to read.
- **Roofs differ first.**
  The usual camera looks down, so every building has its own roof.
- **The back is a side too.**
  Back walls have doors, windows, signs, and goods for deliveries.
- **Fronts stay visible.**
  Trees stand at the ends of a building; see
  [adaptive landscaping](../features/adaptive-landscaping.md).

Each picture shows the state before on the left and after on the right, from the
front, the back, the normal distance, and far away:
[shopping center](./images/commercial-shopping-center.jpg),
[pharmacy](./images/commercial-pharmacy.jpg),
[hardware](./images/commercial-hardware.jpg),
[farm supply](./images/commercial-farm-supply.jpg),
[family diner](./images/commercial-family-diner.jpg),
[grill house](./images/commercial-grill-house.jpg),
[laundry, florist, barber, and bakery](./images/commercial-shops-laundry-florist-barber-bakery.jpg),
[salon, gifts, deli, and books](./images/commercial-shops-salon-gifts-deli-books.jpg).

![District before and after](./images/commercial-district.jpg)

Triangles of a model with its plants in the asset gallery, at the three levels of
detail:

| Model             | Before                  | After                   |
| ----------------- | ----------------------- | ----------------------- |
| Shopping center   | 40,024 / 13,072 / 4,156 | 54,008 / 18,582 / 6,384 |
| Family restaurant | 12,366 / 3,119 / 1,245  | 20,561 / 5,580 / 2,199  |
| Hardware store    | 9,296 / 2,351 / 1,083   | 15,480 / 3,811 / 1,519  |
| Local shops       | 14,462 / 3,593 / 1,663  | 26,868 / 8,481 / 3,251  |
| Pharmacy          | 5,498 / 1,434 / 676     | 12,136 / 3,364 / 1,704  |
| Farm Supply       | 18,352 / 5,827 / 2,563  | 24,588 / 7,547 / 3,211  |

Frame times on 2027-01-02 without traffic and without a frame rate limit,
compared with commit `05045c1`.
Development build, GeForce GT 730, 1500 by 850 pixels, pixel ratio 1.
Both versions ran in turns.
The table shows the range of the runs; each one is a median of 94 frames.
One run with 34 ms in every view was left out, because its repetitions did not
confirm it:

| View                    | Before, ms | After, ms | Draw calls | Triangles, thousands |
| ----------------------- | ---------- | --------- | ---------- | -------------------- |
| Shopping center, normal | 9.6        | 9.9–10.0  | 106 → 106  | 179 → 214            |
| Local shops, normal     | 8.3        | 8.6–8.8   | 97 → 97    | 198 → 253            |
| Family Diner, normal    | 8.9        | 9.4–9.5   | 96 → 97    | 203 → 235            |
| West of Main Street     | 8.4–10.3   | 8.8–9.0   | 105 → 107  | 291 → 353            |
| Main Street from above  | 10.1–11.1  | 10.7–11.3 | 156 → 158  | 426 → 505            |
| Whole district          | 9.5–10.6   | 10.0      | 193 → 195  | 351 → 415            |

Near views cost up to about 0.6 ms more; in the wide views the difference is
within the spread of the runs.

## Measurements

Measured on 2026-12-28 in Chromium with a GeForce GT 730 at 1440 by 810.
These are development measurements, not a guarantee for other devices.

| Scenario                                  | Before | After |
| ----------------------------------------- | ------ | ----- |
| 500 vehicles in isolation, draw calls     | 2,947  | 994   |
| 500 vehicles in isolation, frame time, ms | 9.7    | 8.5   |
| North Village, frames per second, no cap  | 369    | 226   |

The table describes the first restyle with low-poly vehicle bodies.
The Stylized Mid Poly bodies were compared with them later, with 500 vehicles in
isolation:

| Scenario                         | Low poly | Mid poly  |
| -------------------------------- | -------- | --------- |
| Whole group, draw calls          | 994      | 11        |
| Whole group, triangles           | 802,282  | 1,209,746 |
| Whole group, processor time, ms  | 3.1      | 0.9       |
| Whole group, frame time, ms      | 8.2      | 6.9–7.2   |
| Close to a dense jam, draw calls | 919      | 23        |
| Close to a dense jam, triangles  | 741,656  | 1,945,815 |
| Close to a dense jam, frame ms   | 7.1      | 11.9–12.6 |

A close view of a dense jam is slower, because the graphics card draws 100
detailed vehicles.
Frame times vary with the other load of the graphics card.

The first version of the former Pine Creek map had about 970 scenery
objects with about 320,000 triangles.
They added about 90 draw calls and, without a frame limit at 1600 by 900, about 1.5
ms to a median frame: 5.8 instead of 4.4 ms without traffic.
With traffic, the frame rate stayed at the limit of 60 FPS.

With the greenery of streets and blocks, measured on 2026-12-31 at 1500 by 950
without traffic, New Town with about 590 and the former town of Pine Creek with about 1,760
generated objects both ran at 55 FPS on the same graphics card.
There is no measurement of the previous version under the same conditions.

North Village has few vehicles, so the cost of the shadow map and the lit ground
dominates there.

## Limitations

- Physical phones were not tested; the phone view is an emulated viewport.
- The backs of generated signs are plain and dark.
- Only maps with scenery, such as New Town, have buildings and trees.
  The player cannot place them.
