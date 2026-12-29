# Traffitect

Traffitect is a browser-based 3D game focused on road engineering and traffic
simulation.

The current milestone is an initial technical prototype.
It provides a 3D scene, top-down camera controls, a ground plane, visual road
construction, a road network, a lane graph, deterministic routing, and fixed
step traffic simulation.
The prototype also includes automatic traffic generation, junction right-of-way
handling, rerouting, and vehicle signals.
One scenario is included: the town of Pine Creek, where cars belong to homes and
drive to shops.
Maps and scenarios can be exported to and imported from files.
The [asset gallery](docs/features/asset-gallery.md) at `/assets` shows every 3D
model of the game.
Automatic saves and Web Worker simulation are planned
for later stages.

## Stack

- React.
- TypeScript with strict settings.
- Vite.
- Three.js and React Three Fiber.
- `@react-three/drei` for scene controls.
- Zustand for small application state.
- Vitest and React Testing Library.
- ESLint and Prettier.

Playwright is used only for manually selected browser scenarios.
Backend services, authentication, and cloud saves are not part of this initial
setup.

## Requirements

- Node.js 22 or newer.
- npm 10 or newer.

## Installation

```bash
npm install
```

## Development

Start the Vite development server:

```bash
npm run dev
```

Build and preview the production bundle:

```bash
npm run build
npm run preview
```

## Checks

```bash
npm run lint
npm run typecheck
npm run test
npm run format:check
```

Use `npm run test:watch` for watch mode and `npm run format` to format the
repository.

## Project Structure

```text
src/
  assetGallery/ Catalogue of the 3D models on its own page.
  components/   Shared UI components.
  roads/        Pure road editor model and visual path geometry.
  scene/        React Three Fiber scene components and road rendering.
  state/        Minimal Zustand stores.
  traffic/      Lane graph, routing, intersections, and simulation.
  performance/  Runtime performance measurement helpers.
  shared/       Shared theme values and utilities.
  styles/       Global reset, base styles, and design tokens.
  test/         Vitest setup.
```

See the [game design concept](docs/game-design/concept.md), [architecture
overview](docs/architecture/overview.md), and [testing
guide](docs/development/testing.md) for more details.

New road systems and implementation experiments belong in separate development
branches; `main` remains the minimal baseline.
