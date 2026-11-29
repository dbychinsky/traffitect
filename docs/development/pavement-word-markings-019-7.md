# Milestone 019.7 Pavement Word Markings

## Scope

This milestone adds semantic placement of the supported US pavement word
messages:

- STOP
- STOP AHEAD
- YIELD AHEAD
- SLOW
- ONLY

SCHOOL, BUMP, and HUMP remain prepared catalog templates.
They are not exposed by the editor because their required infrastructure or
gameplay semantics are not implemented.

## Data flow

The editor selects a directed lane from the existing lane graph.
The placement stores the template ID, stable ID, segment ID, lane direction,
lane index, and distance along the segment.
The network does not store glyph polygons or world coordinates.

The current road geometry and lane graph resolve the stored placement into a
word layout and a local road pose.
The result is converted to the existing `pavement-symbol` marking kind.
The existing batched renderer paints it with the white marking mesh.

## Validation

- STOP and STOP AHEAD require an effective STOP control on the lane approach.
- YIELD AHEAD requires an effective YIELD control on the lane approach.
- ONLY requires exactly one effective outgoing lane movement.
- Every word must fit inside the current lane and usable road section.
- Junction clearance, crosswalks, traffic-control paint, and other words are
  excluded from the placement interval.

These checks are presentation and editor validation only.
Pavement words do not add traffic rules, routing restrictions, or vehicle
behavior.

## Editor behavior

The markings catalogue exposes one tool for each supported word.
The settings panel provides place, move, and remove actions.
Desktop pointer movement and mobile target confirmation share the same semantic
selection function.
Moving a word uses two operations: select the existing word, then confirm its
new lane position.
Only a successful edit creates a network history entry.

Valid uncommitted placements are rendered as a preview through the same marking
batch as committed words.

## Lifecycle and persistence

Network splitting maps a word to the replacement segment containing its
physical centre and preserves its distance relative to that segment.
Retained-segment edits and deletion prune orphaned placements.
Undo and redo restore the complete immutable network snapshot.
Development JSON import and export validate and round-trip pavement words.
Older files without `pavementWords` retain automatic behavior.

## Verification status

Automated coverage includes semantic placement, persistence, marking
conversion, and batched geometry generation.
TypeScript, ESLint, targeted tests, and formatting checks are run during
implementation.
Manual desktop and mobile verification remains required before this milestone
is accepted.
