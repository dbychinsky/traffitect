# Level of Detail

Level of detail (LOD) keeps nearby models complete and makes a view of the whole
map cheap.
It changes only rendering.
The simulation, the road network, and saved maps do not know about it.

## Levels

| Level | Contents                                                          |
| ----- | ----------------------------------------------------------------- |
| 0     | The complete model with its complete material                     |
| 1     | Sharp instead of softened edges, no parts below about 0.045 units |
| 2     | Silhouette and main colours, no parts below about 0.13 units      |

It applies to ordinary vehicles, service vehicles, buildings, plants, other
scenery, depots, work zones, and STOP, YIELD, and pedestrian crossing signs.

Roads, markings, traffic signals, and lane-use signs always keep their complete
geometry.
They have to stay readable at every scale.

## Selection

The level depends on the size on the screen in CSS pixels per scene unit.
This value includes the distance, the field of view, and the height of the
viewport.
All models share one scale, so it tells how many pixels a window or a fence
covers in every model.

| Group             | Level 1 below | Level 2 below |
| ----------------- | ------------: | ------------: |
| Models            |            27 |            15 |
| Ordinary vehicles |            64 |            21 |
| Signs             |            30 |         never |

- An object has to cross a limit by 10% before it changes (`DETAIL_HYSTERESIS`),
  so it cannot change back and forth at a limit.
- At most 100 vehicles are at level 0; the nearest ones have priority.
- An object smaller than 2.5 pixels is not drawn, and one smaller than 6 pixels
  casts no shadow.
- An object dissolves from one level into the next one, see
  [Transitions](#transitions).
- Signs have only two levels.
  Level 0 has the real text, and at level 1 bars replace the letters.
- Below 38 pixels per unit, signs grow gradually up to 1.8 times their size, so
  their shape and colour stay visible on the whole map.
- On an overview, vehicles show only their brake lights.

## Transitions

A level change takes 0.35 seconds (`DETAIL_FADE_SECONDS`).
During this time, the object is drawn at both levels.
A fine pattern decides for every pixel which of the two is visible, so together
they always cover the whole object.
Nothing becomes transparent, and nothing has to be sorted.

- A transition always ends before the next one starts.
- An object that appears for the first time or is outside the view changes at
  once.
- A vehicle keeps its transition when it moves to another slot of the pool.
- Shadows change at once, because the levels cast almost the same shadow.

## Implementation

- `src/scene/lod/detailLevels.ts` contains all limits and the selection.
- `lodView.ts` measures objects for a camera and tests the view frustum and the
  shadow area.
- `instanceBatch.ts` is one instanced mesh whose instances are collected again
  when something changes.
- `detailFade.ts` keeps the progress of a transition.
- `fadeBatch.ts` is a batch for dissolving objects.
  `createFadeMaterial` adds the pattern to any model material.
- `lodInstances.ts` draws a fixed list of static objects.
  `<LodObjects>` connects it to the frame loop.
- `lodModel.ts` builds all levels from one description of a model.
  `buildAtDetail` tells the functions in `modelParts.ts` to simplify or leave out
  small parts.
  `createPlantModel` does the same for [plants](../features/plants.md), which have
  their own material, limits, and shapes for shadows.
  A model that needs another shape at a distance, for example a tree, asks
  `getModelDetail`.

React renders a group once for each list of objects, not for each object or
frame.
Static objects are tested only while the camera moves or a level changes, and the graphics card
receives new matrices only for a batch whose objects have changed.

Vehicles use the same batches and limits in `vehicleBodyInstances.ts`.
Levels 1 and 2 calculate the reflection of the sky for each vertex and have no
reflection of the sun.

## Shadows

- Visible meshes of these models cast no shadows.
  Separate batches exist only in the shadow map.
  They use the geometry of level 1 or 2, and variants with the same shape share
  one batch.
- An object outside the view can still cast a visible shadow.
  An object outside the shadow area is left out.
- The shadow map has half the resolution when the whole map is visible.

## Performance

Measured on a former map, the first version of Pine Creek, with 23 paused vehicles at the same simulation time and
with the same cameras, 1920 × 1080, without a frame rate limit, in headless
Chromium on an NVIDIA GeForce GT 730.
Draw calls and triangles include the shadow pass.
The values before the change belong to commit `d15677f`.

| Camera                    | FPS       | Median frame, ms | p95 frame, ms | Draw calls | Triangles, thousands |
| ------------------------- | --------- | ---------------- | ------------- | ---------- | -------------------- |
| Street, 10 units away     | 139 → 141 | 7.2 → 7.1        | 12.1 → 9.9    | 343 → 147  | 717 → 139            |
| District, 34 units        | 119 → 159 | 8.4 → 6.3        | 12.5 → 7.7    | 629 → 227  | 741 → 259            |
| Start of the scenario, 59 | 125 → 189 | 8.0 → 5.3        | 13.9 → 10.3   | 754 → 293  | 757 → 243            |
| Whole map, 90 units       | 130 → 227 | 7.7 → 4.4        | 12.6 → 9.0    | 782 → 288  | 760 → 173            |
| Whole map from above, 90  | 125 → 222 | 8.0 → 4.5        | 11.9 → 8.9    | 778 → 285  | 760 → 167            |

- 67 roadside signs caused 469 of the 782 draw calls on the whole map.
- On the street, the frame time hardly changes, because the ground and the road
  fill the screen there.
- A level change was measured by reaching one camera position from both sides of a
  limit.
  At most 0.22% of the pixels changed clearly.

With transitions, on the former Pine Creek map with a limit of 60 FPS and
1500 × 1000 pixels:

- Zooming across all levels keeps an average frame of 16.7 to 16.8 ms, and at
  most a single frame of 33 to 50 ms.
- With 115 running vehicles, the game keeps 60 FPS, with 19.5 ms at p95.

## Limitations

- Vehicles above the limit of 100 detailed ones change to level 1 without a
  transition.
- Sign text, contact shadows, and vehicle lamps switch at the start of a
  transition.
- Small objects appear at their minimum size without a transition.
- Traffic signals and lane-use signs are separate meshes.
  A map with many of them has more draw calls.
- The limits were tuned on a desktop screen, not on a physical phone.
