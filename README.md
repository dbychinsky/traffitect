# Traffitect

Traffitect is a browser-based 3D game focused on road engineering and
traffic simulation.

The current milestone is an initial technical prototype. It provides a 3D
scene, top-down camera controls, a ground plane, and visual road construction
with optional 90 degree angle snap and local pavement connections. Road network
connectivity, vehicles, routing, and traffic simulation are planned for later
stages.

## Stack

- React.
- TypeScript with strict settings.
- Vite.
- Three.js and React Three Fiber.
- `@react-three/drei` for scene controls.
- Zustand for small application state.
- Vitest and React Testing Library.
- ESLint and Prettier.

Playwright, Web Workers, backend services, authentication, and persistence are
not part of this initial setup.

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
  components/   Shared UI components.
   roads/        Pure road editor model and visual path geometry.
   scene/        React Three Fiber scene components and road rendering.
  shared/       Shared theme values and utilities.
  state/        Minimal Zustand stores.
  styles/       Global reset, base styles, and design tokens.
  test/         Vitest setup.
```

See the [game design concept](docs/game-design/concept.md),
[architecture overview](docs/architecture/overview.md), and
[testing guide](docs/development/testing.md) for more details.

New road systems and implementation experiments belong in separate development
branches; `main` remains the minimal baseline.
