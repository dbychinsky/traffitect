# Architecture Overview

## Current Scope

The current implementation is a minimal browser prototype. It renders a 3D
scene with a ground plane, lighting, and orbit camera controls. It does not yet
contain road construction, a road network, routing, vehicles, or traffic
simulation.

## Application Flow

The application starts in `src/main.tsx`.

`main.tsx` validates the root element, enables React `StrictMode`, and renders
`App`.

`App` composes the two current application areas:

- `BrandHeader` provides the project title and scene status.
- `CityScene` owns the React Three Fiber `Canvas` and its scene contents.

The scene reports its initial readiness through `useViewStore`. This store holds
only UI-relevant readiness state. It does not contain camera transforms,
per-frame object positions, road data, or vehicle data.

## Module Responsibilities

### Application Setup

- `src/main.tsx` is the browser entry point.
- `src/App.tsx` is the application composition root.
- `src/App.module.css` provides the application-level layout.

### 3D Scene

- `src/scene/CityScene.tsx` creates the R3F canvas.
- The scene currently contains a neutral background, a ground plane, ambient
  light, a directional shadow-casting light, and `OrbitControls`.
- Camera movement is handled by the control component and is not stored in
  React state or Zustand.

### Shared UI

- `src/components/BrandHeader/` contains the reusable project header.
- Component-specific visual styles are kept in the co-located CSS module.

### State Management

- `src/state/viewStore.ts` contains the typed Zustand store for scene readiness.
- No stores exist yet for roads, lanes, vehicles, routing, or simulation.

### Shared Values

- `src/shared/theme/colors.ts` centralizes the colors used by the 3D scene.
- `src/styles/` contains global reset, base styles, and CSS design tokens.

## Planned Boundaries

Future road geometry, road network, lane graph, routing, traffic simulation,
worker communication, and persistence must be added as separate modules. Traffic
simulation must remain independent from React and Three.js. These systems are
planned and are not implemented by the current prototype.
