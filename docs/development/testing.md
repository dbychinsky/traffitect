# Testing Guide

## Test Tools

- Vitest runs unit and integration tests.
- React Testing Library tests user-visible React behavior.
- `@testing-library/user-event` is available for realistic browser-like input.
- `@testing-library/jest-dom` provides DOM-specific matchers.
- TypeScript checks the project types without emitting files.
- ESLint checks source code quality.
- Prettier checks repository formatting.

Playwright is planned for later browser-level user scenarios. It is not
installed or configured in the current prototype.

## Commands

Run the unit test suite once:

```bash
npm run test
```

Run Vitest in watch mode:

```bash
npm run test:watch
```

Run the other project checks:

```bash
npm run typecheck
npm run lint
npm run format:check
npm run build
```

## Current Tests

The current tests cover:

- `BrandHeader` rendering its project name and initial scene status.
- `useViewStore` transitioning the scene status to `ready`.

The R3F canvas is not rendered by the current DOM tests because WebGL scene
behavior belongs to browser-level coverage. A future E2E test should verify that
the scene loads and that camera controls respond to user input.

## Testing Rules

- Add a unit test for new simulation or domain logic.
- Add a regression test for every bug fix.
- Test road network connections and routing separately from rendering.
- Test worker contracts separately from the simulation implementation when
  Web Workers are introduced.
- Use browser-level tests for critical UI flows once those flows exist.
- Do not use Playwright as the primary performance benchmark.
