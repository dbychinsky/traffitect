# Architecture Overview

## Current Scope

The current implementation is a browser prototype. It renders a 3D scene with
a ground plane, lighting, and orbit camera controls. It includes an initial
road editor that creates visual road segments with optional 90 degree angle
snap. It does not contain a road network, routing, vehicles, or traffic
simulation.

## Application Flow

The application starts in `src/main.tsx`.

`main.tsx` validates the root element, enables React `StrictMode`, and renders
`App`.

`App` composes the two current application areas:

- `BrandHeader` provides the project title and scene status.
- `CityScene` owns the React Three Fiber `Canvas` and its scene contents.
- `RoadToolbar` selects the road tool and exposes its construction controls.

The scene reports its initial readiness through `useViewStore`. This store holds
only UI-relevant readiness state. It does not contain camera transforms,
per-frame object positions, road data, or vehicle data.

## Module Responsibilities

### Application Setup

- `src/main.tsx` is the browser entry point.
- `src/App.tsx` is the application composition root.
- `src/App.module.css` provides the application-level layout.

### 3D Scene and Road Editor

- `src/scene/CityScene.tsx` creates the R3F canvas.
- The scene currently contains a neutral background, a ground plane, ambient
  light, a directional light, `OrbitControls`, and initial road rendering.
- Camera movement is handled by the control component and is not stored in
  React state or Zustand.
- `src/scene/roads/RoadEditorInput.tsx` converts terrain pointer input into
  editor actions.
- `src/scene/roads/RoadNetwork.tsx` renders committed and preview road surfaces.
- `src/roads/model.ts` contains pure road-point and angle-snap logic.
- `src/roads/roadGeometry.ts` creates a rounded visual path from stored points.

### Shared UI

- `src/components/BrandHeader/` contains the reusable project header.
- Component-specific visual styles are kept in the co-located CSS module.

### State Management

- `src/state/viewStore.ts` contains the typed Zustand store for scene readiness.
- `src/state/roadEditorStore.ts` owns the road editing state and visual roads.
- No stores exist yet for lanes, road network connectivity, vehicles, routing,
  or simulation.

### Shared Values

- `src/shared/theme/colors.ts` centralizes the colors used by the 3D scene.
- `src/styles/` contains global reset, base styles, and CSS design tokens.

## Planned Boundaries

Future road network, lane graph, routing, traffic simulation, worker
communication, and persistence must be added as separate modules. Traffic
simulation must remain independent from React and Three.js. These systems are
planned and are not implemented by the current prototype.
