# Milestone 019.8 Road Marking Integration

## Scope

This milestone integrates the supported road-marking catalogue with the
existing road network, lane graph, renderer, editor history, persistence, and
desktop and mobile input paths.

The integrated pavement word catalogue contains STOP, STOP AHEAD, YIELD AHEAD,
SLOW, and ONLY.
SCHOOL, BUMP, and HUMP remain hidden future templates.

## Integration points

- `RoadMarkingConfiguration` stores semantic word placements.
- `RoadNetwork` split, retention, and deletion paths remap or prune them.
- Development JSON validates and round-trips the placement fields.
- `buildRoadMarkings` converts resolved words to the existing
  `pavement-symbol` marking kind.
- The existing white batched marking mesh renders the glyph polygons.
- The editor HUD exposes the supported catalogue entries and place, move, and
  remove actions.
- Desktop pointer selection and mobile target confirmation share the same
  placement and validation functions.
- Undo and redo use the existing immutable network snapshots.

## Regression boundaries

Pavement words do not alter lane connectivity, routing, traffic signals, right
of way, vehicle stopping, or simulation state.
STOP and YIELD word validation reads existing effective traffic-control
markings.
ONLY validation reads existing effective lane movements.

No new road system, traffic rule, arbitrary text input, or future
infrastructure is introduced.

## Verification status

Automated tests cover placement, validation, persistence, rendering conversion,
lane-graph invariance, and split remapping.
TypeScript, ESLint, Prettier, targeted tests, and the production build pass.
The full test suite is also run, with any environment-only timeout recorded in
the task report rather than hidden.

Browser smoke verification confirms the supported word tools are visible in the
Markings catalogue and that their settings expose place, move, and remove
actions on mobile and desktop viewport sizes.
Manual visual acceptance of placement and movement on a real road network
remains pending user verification.
