# Plants

Trees, shrubs, and hedges follow one direction, Stylized Naturalism: natural
shapes with small leaves, soft shade inside the crown, and as much detail as the
buildings beside them.

## Species

| Plant          | Crown                                     | Shapes                                                |
| -------------- | ----------------------------------------- | ----------------------------------------------------- |
| Broadleaf tree | Dense, or airy for the third shape        | Full linden, narrow hornbeam, spreading oak           |
| Maple          | Broad and low, airy for the second shape  | Dome, flat layers on long branches, uneven dome       |
| Birch          | Airy, with hanging twigs on a white trunk | Slender, two trunks, leaning                          |
| Conifer        | Tiers of boughs around a dark cone        | Spruce, slender fir, open pine with a visible trunk   |
| Shrub          | Dense and low                             | Spreading, upright                                    |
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

Maps show the end of summer: most maples, some birches, and a few other trees have
already turned.
`TURNED_SHARES` in `plantLook.ts` contains the shares.
There is no control that changes the season of a whole map.

## Rendering

One plant is one instanced draw call with `plantMaterial`.

- **Texture.** `plantTexture.ts` paints leaves, needles, and bark into one gray
  texture of 1024 by 512 pixels.
  The small leaves therefore cost no triangles.
  The smaller versions of the texture keep the density of the leaves, so a distant
  crown does not get thin.
- **Colour.** The model contains the light and the shade, and the instance
  contains the tone.
  The bark ignores the tone.
  Another season needs no other model.
- **Transparency.** Leaves are cut out of their cards. They are never blended or
  sorted.
  Cards that look away from the camera are not drawn, because their crown hides
  them.
- **Shadows.** A simple closed shape casts the shadow.
  The cards do not take part, because a shadow map would need the texture for
  them.
- **Levels.** Plants change to a simpler level earlier than other models
  (`PLANT_DETAIL_LIMITS`), because overlapping cards cost more than their
  triangles.

| Plant          | Triangles at levels 0, 1, 2 |
| -------------- | --------------------------- |
| Broadleaf tree | 976, 292, 52                |
| Birch          | 1,080, 452, 52              |
| Conifer        | 367, 98, 50                 |
| Shrub          | 360, 136, 30                |
| Hedge          | 162, 34, 22                 |

The plants on the site of a building are a part of its model.
`createLodModel` separates them as `plants`, because they need `plantMaterial`.

### Measurement

Frame times of New Town without traffic on 2027-01-01, compared with the former
leaves from folded triangles (commit `9d22faf`).
Both versions ran in turns in one browser, 1500 by 950 pixels, without a frame rate
limit, in the development build.
Values are medians of five runs.

| Camera     | Before, ms | After, ms |
| ---------- | ---------- | --------- |
| Whole town | 6.5        | 7.0       |
| Street     | 8.7        | 9.9       |
| Close      | 6.6        | 7.4       |

The map needs about 0.3 s more to open in the development build.

## Limitations

- Plants do not move in the wind.
- The shadow of a tree has no single leaves.
- All three young trees on the sites of buildings share one shape.

## Implementation

`src/scene/scenery/plants/` contains:

- `plantGeometry.ts` — the builders for every plant.
- `treeSpecies.ts` — the shapes of the trees.
- `plantFoliage.ts` — crowns, boughs, and hedges.
- `crownShape.ts` — the soft volume of a crown with its normals and shade.
- `plantWood.ts` — trunks, roots, and branches.
- `plantLook.ts` — tones, seasons, and the differences between plants.
- `plantTexture.ts` and `plantMaterial.ts` — the texture and the material.
