# Plants

Trees, shrubs, and hedges belong to a stylized architectural miniature: natural
shapes, crowns from rounded masses of leaves, soft shade between them, and as much
detail as the buildings beside them.
Single leaves are painted and never stand out as noise.

## Species

| Plant          | Crown                                     | Shapes                                                |
| -------------- | ----------------------------------------- | ----------------------------------------------------- |
| Broadleaf tree | Dense, or airy for the third shape        | Full linden, narrow hornbeam, spreading oak           |
| Maple          | Broad and low, airy for the second shape  | Dome, flat layers on long branches, uneven dome       |
| Birch          | Airy, with hanging twigs on a white trunk | Slender, two trunks, leaning                          |
| Conifer        | Tiers of boughs around a dark cone        | Spruce, slender fir, open pine with a visible trunk   |
| Shrub          | Dense and low; a few bloom                | Spreading, upright                                    |
| Hedge          | Clipped sides with a soft upper edge      | Two widths; the sites of buildings use the same hedge |

- A dense crown is one soft volume.
  An airy crown has a volume for each group of leaves, so the branches show.
- Trunks widen into roots, and main branches bend toward the leaves.
- Each plant of a map gets its own width, height, tone, and brightness from its
  id.
  It never becomes wider than its model, so it stays inside its footprint.
  All pieces of a hedge are equal.
- The places of plants belong to
  [adaptive landscaping](./adaptive-landscaping.md) and the sites of buildings.

## Seasons

Every deciduous plant has green summer tones and muted autumn tones.
Conifers and hedges stay green.

Maps show summer.
The autumn tones appear only as variants in the
[asset gallery](./asset-gallery.md).
There is no control that changes the season of a whole map.

## Rendering

One plant is one instanced draw call with `plantMaterial`.

- **Crowns.** A closed dark core carries flat cards, the tufts.
  The shader turns each tuft toward the camera, so a crown has a leafy outline from
  every side.
  Tufts that look steeply down are left out, because the camera looks from above.
- **Texture.** `plantTexture.ts` paints tufts, blossoms, boughs, leaves, and bark
  into one gray texture of 1024 by 512 pixels.
  The smaller versions of the texture keep the density of the leaves, so a distant
  crown does not get thin.
- **Colour.** The model contains the light and the shade, and the instance
  contains the tone.
  The bark ignores the tone.
  Another season needs no other model.
- **Transparency.** The edges of tufts are cut out. They are never blended or
  sorted, and only their outer side is drawn.
- **Shadows.** A simple closed shape casts the shadow.
  The tufts do not take part, because a shadow map would need the texture for
  them.
  Plants cast shadows but do not show shadows of other objects on their leaves.
- **Levels.** Plants change to a simpler level earlier than other models
  (`PLANT_DETAIL_LIMITS`), because overlapping tufts cost more than their
  triangles.

| Plant          | Triangles at levels 0, 1, 2 |
| -------------- | --------------------------- |
| Broadleaf tree | 770, 428, 40                |
| Maple          | 766, 422, 42                |
| Birch          | 696, 398, 44                |
| Conifer        | 367, 98, 50                 |
| Shrub          | 142, 42, 28                 |
| Hedge          | 146, 34, 22                 |

The table shows the first shape of each plant.
A test limits every shape to 1,150 triangles at level 0.

The plants on the site of a building are a part of its model.
`createLodModel` separates them as `plants`, because they need `plantMaterial`.

### Measurement

[Visual style](../game-design/visual-style.md#art-direction-slice) contains the
frame times of the current plants together with the other changes of that stage.

## Limitations

- Plants do not move in the wind.
- The shadow of a tree has no single leaves.
- All three young trees on the sites of buildings share one shape.
  The grocery store also has grown trees with the spreading shapes of the landscape.

## Implementation

`src/scene/scenery/plants/` contains:

- `plantGeometry.ts` — the builders for every plant.
- `treeSpecies.ts` — the shapes of the trees.
- `plantFoliage.ts` — crowns, boughs, and hedges.
- `crownShape.ts` — the soft volume of a crown with its normals and shade.
- `plantWood.ts` — trunks, roots, and branches.
- `plantLook.ts` — tones, seasons, and the differences between plants.
- `plantTexture.ts` and `plantMaterial.ts` — the texture and the material.
