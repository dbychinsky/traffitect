# Visual Style — Stylized Miniature 3D

This document defines the look of the 3D scene.
Follow it for every new model, material, and light.

**Main principle: realistic roads in a stylized miniature world.**
Roads, markings, signs, and signals stay close to reality because the player
reads them.
Everything around them looks like a carefully made scale model that is pleasant
to watch.

Voxel Tycoon and Tiny Glade are references for the mood, not sources to copy.
The identity of Traffitect is a sage meadow, warm concrete, teal roofs, and an
orange road service.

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

All colours are tokens in `src/shared/theme/colors.ts`.
Do not write colours in components.

| Area             | Direction                               | Tokens                                   |
| ---------------- | --------------------------------------- | ---------------------------------------- |
| Ground           | Muted sage meadow with broad patches    | `ground`                                 |
| Plants           | Two related greens                      | `foliageDark`, `foliageLight`            |
| Asphalt          | Neutral mid-grey, slightly cool         | `roadAsphaltTint`                        |
| Sidewalk, curb   | Warm light concrete                     | `roadSidewalk*`, `roadCurb*`             |
| Depot            | Cream walls, teal roofs, orange accents | `depot*`                                 |
| Road service     | Orange and cream                        | `depotAccent`, `serviceVehicle*`         |
| Ordinary traffic | Ten friendly paints                     | `vehiclePaintColors`                     |
| Glass, tyres     | Blue slate and soft charcoal, not black | `vehicleGlass`, `vehicleTyre`            |
| Editor previews  | Mint is valid, red is invalid           | `roadPreviewValid`, `roadPreviewInvalid` |

- Orange belongs to the road service.
  Ordinary vehicles never use it.
- Editor colours must stand out from the green ground.
  Valid previews are therefore mint and not green.
- Do not use pure black or pure white for objects.

## Light and Materials

`SceneLighting` contains the only lights of the game scene.

- The renderer uses no tone mapping, so a sunlit surface shows its colour token.
  The sum of the sun and the sky must stay close to pi; a higher sum clips light
  colours.
- The shadow area follows the camera (`shadowView.ts`) and moves in whole texels,
  which keeps static shadows still.
  The shadow map has 2048 pixels, or 1024 on touch devices.
- Vehicles, buildings, equipment, poles, and signs cast shadows.
  Roads, curbs, and markings only receive them, or ignore them.
- Markings, sign faces, and signal lenses use unlit materials.
  A shadow must never hide them.

Models use `miniatureMaterial`: matte, with vertex colours.
Asphalt keeps its scanned texture with softened relief.
The ground has a small generated texture.
Prefer vertex colours to a new texture.

## Building a Model

Use `src/scene/models/modelParts.ts`:

| Part                 | Use                                                |
| -------------------- | -------------------------------------------------- |
| `block`              | Default body with softened edges                   |
| `hull`               | Cabins, bonnets, and roofs that become narrower    |
| `cylinder`, `wheels` | Tanks, drums, posts, and tyres with light hubs     |
| `blob`               | Shrubs, tree crowns, and heaps of material         |
| `box`                | Tiny details                                       |
| `assembleModel`      | Merges the parts and darkens the base of the model |

- The front faces positive x, and the origin is on the ground.
- One model is one geometry and one draw call.
  Share it between all instances.
- Budget: about 850 triangles and 900 vertices for ordinary traffic, and 1,700
  triangles for a service vehicle.
- The glass of a service vehicle is one dark sloped hull below a painted roof.
  This makes the direction of a vehicle visible from above.
- Give each machine one exaggerated feature: the sand in the dump truck, the
  drums and canopy of the roller, the tanks and arrow board of the line marker,
  the boom of the aerial platform, and the ladder on the service car.

### Ordinary Vehicles

Ordinary vehicles are Modern Stylized Low Poly models of current cars.
They do not use the block parts above.

![Body styles](./images/visual-style-body-styles.jpg)

| Vehicle type | Body styles          | Recognised by                                      |
| ------------ | -------------------- | -------------------------------------------------- |
| Hatchback    | Hatchback, crossover | Short tail; high body, dark cladding, roof rails   |
| Sedan        | Sedan, van           | Boot and arched roof; tall closed body, short nose |

- `vehicleBodyStyles.ts` describes a body as cross-sections from the nose to the
  tail.
  Change proportions there.
- `vehicleBodyGeometry.ts` connects the sections into one continuous surface
  with open wheel arches.
  `vehicleBodySurface.ts` shades it as a rounded body.
- Lights and signal lamps are patches on this surface, not separate blocks.
  Lit lamps continue over the shoulder, so they are visible from above.
- A style never exceeds the registered length and width.
  The visual height differs: about 0.21 for the sedan, 0.23 for the hatchback,
  0.25 for the crossover, and 0.29 for the van, measured from the road.
- The style and the paint follow from the vehicle id.
  They have no meaning for the simulation.

## Checklist for Visual Changes

1. Compare the scene from the far, default, and closest camera, and on a phone
   viewport.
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

## Measurements

Measured on 2026-12-28 in Chromium with a GeForce GT 730 at 1440 by 810.
These are development measurements, not a guarantee for other devices.

| Scenario                                  | Before | After |
| ----------------------------------------- | ------ | ----- |
| 500 vehicles in isolation, draw calls     | 2,947  | 994   |
| 500 vehicles in isolation, frame time, ms | 9.7    | 8.5   |
| North Village, frames per second, no cap  | 369    | 226   |

The frame time includes the current vehicle bodies.
The simpler bodies of the first restyle needed 7.1 ms.

North Village has few vehicles, so the cost of the shadow map and the lit ground
dominates there.

## Limitations

- Physical phones were not tested; the phone view is an emulated viewport.
- The ground texture repeats every 40 scene units, which can be noticed from the
  highest camera.
- The backs of generated signs are plain and dark.
- The surroundings are empty: trees and houses outside the depot are not part of
  the current scope.
