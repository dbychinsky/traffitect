# Asset Gallery

The asset gallery is a visual catalogue of the 3D models that exist in the game.
It is a page of its own at `/assets`.
The **Asset Gallery** link beside the map menu opens it in a new tab.
On a touch layout, the link is in the **Options** window.

## Page

- The navigation lists categories and subcategories with the number of assets.
- The search finds assets whose name contains every typed word, inside the
  selected category.
  If it finds nothing, one button shows all assets again.
- Each card shows a picture and the name of a model.
  Drag the picture sideways, or press the left and right arrow keys on a focused
  card, to rotate the model in place.
  The card keeps its last angle until the page is closed.
- A click or a tap without a drag opens the viewer, which starts with its own
  first view.
  On a touch screen, a vertical swipe on a picture still scrolls the page.

## Viewer

- Drag to rotate, use the wheel or pinch to zoom, or use the buttons.
  **Reset** returns to the first view.
- **Level of detail** shows a level of the game. It exists only for models with
  [levels of detail](../architecture/level-of-detail.md).
- **Wireframe** shows the edges of the triangles.
  Letters on signs stay solid, because a shader draws them.
- The number of triangles belongs to the shown level.
  It includes switched lamps, but not shadows or the ground.
- **Variant** shows the other appearances of a building or a plant.
- **Paint** exists only for vehicles that the game paints.
- **Lights** exist only for traffic vehicles: brake lights, both turn signals, and
  the headlight flash. Both turn signals together are the hazard lights.
- Escape closes the viewer, and the focus returns to the card.

## How it works

- `src/assetGallery/registry/` lists the assets.
  An entry only refers to a model of the game, so changes to that model appear in
  the gallery without further work.
- `AssetPreview` renders an entry with the geometry, materials, and components of
  the game.
  Roads are small sample networks that the road renderer of the game draws.
- `AssetStage` owns the only scene canvas.
  While the viewer is closed, it draws the pictures of visible cards one after
  another and then stops rendering.
  A card that the user rotates comes first: each frame is copied from this canvas
  to a plain 2D canvas in the card, so there is no second scene context.
  Pictures are kept until the page is closed.
- The text renderer (`troika-three-text`) creates one more small WebGL context
  for its letters, as it does in the game.
- `AppRouter` loads the page only at its address.
  It is not a part of the code that the game loads, and it runs no simulation.
- The build copies `index.html` to `assets/index.html`, so a static host can serve
  the address without a fallback rule.

## Add a model

- **A new scenery kind, vehicle body style, service vehicle, road profile, work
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

## Limitations

- There is no category for rural roads, because the game has no rural road model.
- Curbs without a sidewalk exist in the road renderer, but the game map does not
  use them.
- Signals have no program in the gallery, so they are red.
- Lane-use signs, signals, roads, and single work zone objects have one geometry
  and offer no levels.
- Service vehicles and parked cars of scenery models have fixed colours and no
  switchable lamps.
