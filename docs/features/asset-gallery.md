# Asset Gallery

The asset gallery is a visual catalogue of the 3D models that exist in the game.
It shows the scenery that stands on a bundled map, and the vehicles, roads, signs,
and equipment that traffic or the player can add to it.
The only exceptions are the [tree studies](#tree-studies), which no map uses yet.
It is a page of its own at `/assets`.
The **Asset Gallery** link beside the map menu opens it in a new tab.
On a touch layout, the link is in the **Options** window.

## Page

- The navigation lists categories and subcategories with the number of assets.
  Agricultural Equipment has its own category for reusable farm machinery.
- The search finds assets whose name contains every typed word, inside the
  selected category.
  If it finds nothing, one button shows all assets again.
- Each card shows a model with its name, category, and number of triangles, and
  contains all its controls.
  There is no separate view of a model.
- The **Per row** switch in the top right corner shows three or five cards in a
  row.
  Five is the first choice, and the browser keeps the choice.
  A narrower window shows fewer cards, so that no card gets too small for its
  controls.

## Cards

- Drag the picture to rotate and tilt the model in place.
  On a touch screen, a vertical swipe still scrolls the page.
- The buttons rotate and zoom, also from the keyboard.
  **Reset** returns to the first view and keeps the other choices.
- Drop-down lists contain the choices that a model supports:
    - **Paint** exists only for vehicles that the game paints.
    - **Lights** exist only for traffic vehicles: brake lights, turn signals, hazard
      lights, and the headlight flash.
      Emergency vehicles also have beacons.
      The vehicles of the road service have no lights in the game yet.
      Blinking lamps stay lit when the system asks for reduced motion.
    - **Detail** exists only for models with
      [levels of detail](../architecture/level-of-detail.md).
      Signs have two levels, other models have three.
    - **Display** switches to a wireframe of the triangles.
      Letters on signs stay solid, because a shader draws them.
    - **Variant** shows the other appearances of a building or a plant.
- The number of triangles belongs to the shown level.
  It includes switched lamps, but not shadows or the ground.

A card keeps its choices until the page is closed.

## How it works

- `src/assetGallery/registry/` lists the assets.
  An entry only refers to a model of the game, so changes to that model appear in
  the gallery without further work.
- `AssetPreview` renders an entry with the geometry, materials, and components of
  the game.
  Roads are small sample networks that the road renderer of the game draws.
- Parking and paved station entrances use the road asphalt textures in both the
  gallery and the map.
  Their markings and other scenery remain separate from the textured layer.
- Station flags hang and ripple on the map and are still in gallery pictures.
- `AssetStage` owns the only scene canvas, which is outside the visible page.
  It draws the pictures of visible cards one after another and then stops
  rendering.
  A changed card comes first: each frame is copied from this canvas to a plain 2D
  canvas in the card, so there is no second scene context.
- A picture waits until the textures and the fonts of its model are loaded, for
  at most 4 seconds.
- `thumbnailStore.ts` keeps the look of every changed card (`AssetLook`), the
  finished pictures, and the order in which the stage draws.
- A card with blinking lamps has two pictures, lit and dark. CSS alternates them,
  so blinking needs no rendering.
- The text renderer (`troika-three-text`) creates one more small WebGL context
  for its letters, as it does in the game.
- `AppRouter` loads the page only at its address.
  It is not a part of the code that the game loads, and it runs no simulation.
- The build copies `index.html` to `assets/index.html`, so a static host can serve
  the address without a fallback rule.

## Add a model

- **A new scenery kind:** add it to `SCENERY_KINDS` and its model builder, place it
  on a bundled map, and give it a name and a category in `sceneryAssets.ts`.
  A test fails when the gallery and the maps do not contain the same scenery.
- **A new vehicle body style, service vehicle, road profile, work
  zone object, or pavement word:** the project does not compile until the kind has
  a name (and, where needed, a subcategory) in the matching file of
  `src/assetGallery/registry/`.
- **Another model with levels of detail:** add an entry of the kind `lod` with its
  `getModel` function.
- **A model of a new kind:** extend `AssetModel` in `assetTypes.ts` and add its
  preview to `AssetPreview`.
- **A new category:** add it to `ASSET_CATEGORIES`.
  A test rejects categories without assets.

`viewDirection` changes the first view of an asset, and `focus` limits it to a part
of a road sample.

## Lane changes

**Roads > Lane changes** shows connections between road types with the road renderer
of the game.
Four samples have the same width on both sides, one of them on a curve, so only the
line between both directions moves.
One sample becomes wider by one lane.

## Tree studies

**Nature > Tree studies** compares three drafts of one broad deciduous tree.
They prepare a new style for all plants, Stylized Naturalism, and no map uses them
until one direction is chosen.
**Variant** shows each draft in a fresh, a deep, and a warm green.

| Draft           | Crown                                                       | Triangles at levels 0, 1, 2 |
| --------------- | ----------------------------------------------------------- | --------------------------- |
| A: soft volumes | One closed volume with painted leaves                       | 1,720, 420, 100             |
| B: fine leaves  | Cards with small leaves over a dark core of the same volume | 1,080, 320, 144             |
| C: airy layers  | Flat groups of leaves at the ends of visible branches       | 1,460, 540, 280             |

- `src/scene/scenery/trees/crownShape.ts` joins groups of leaves into one soft
  volume.
  It also gives the normals and the shade between the groups.
- `leafTexture.ts` paints the small leaves, so they cost no triangles.
  Its smaller versions keep their density, so a distant crown does not get thin.
- `leafMaterial.ts` cuts the leaves out without transparency or sorting, so the
  material can be used for instanced meshes.
- Each draft has a second mesh with this material for its leaves.
- The crown of draft A is closed, so its outline stays plain.

## Limitations

- There is no category for rural roads, because the game has no rural road model.
- Curbs without a sidewalk exist in the road renderer, but the game map does not
  use them.
- Signals have no program in the gallery, so they are red.
- Lane-use signs, signals, roads, and single work zone objects have one geometry
  and offer no levels.
- Service vehicles and parked cars of scenery models have fixed colours and no
  switchable lamps.
