# Lane-use Control Signs 019.10

## Scope and status

Milestone 019.10 derives visible US R3-8 intersection lane-control signs and
eligible R3-7 mandatory-movement signs from the effective lane graph. It adds a
presentation-only per-approach visibility preference to the existing Approach
Priority workflow. It does not add overhead signs, traffic lights, new road
profiles, road geometry changes, or a lane-movement editor.

Generated signs are not persisted. An absent
`markingConfiguration.laneUseControlSigns` entry means Automatic; the only
stored value is `hidden`. JSON import/export, pruning, segment-split remapping,
and editor undo/redo apply to this semantic override. Visibility does not affect
connectivity, routing, right-of-way, simulation reconciliation, or active
vehicles.

## Derivation and eligibility

`buildLaneUseControlSigns()` consumes the `RoadNetwork` and effective
`LaneGraph.connections`. For every supported incoming approach, the builder
collects each lane's effective movement set, orders lanes from the approaching
driver's right to left, and derives a sign face without inventing a movement.
Changing effective connections therefore changes the sign content on the next
network render, while hiding the sign leaves those connections untouched.

- R3-8 is generated for two- or three-lane approaches with distinct movement
  sets and an effective movement available for every represented lane.
- R3-7 is preferred for a two-lane approach when the rightmost lane is
  exclusively right-turn, or the leftmost lane is exclusively left-turn, and
  the adjacent lane permits straight movement. The paired R3-8 is omitted.
- Other lane counts, identical movement sets, and approaches with an unavailable
  movement set are omitted rather than approximated.

The generated face, pole, advance distance, and roadside offset use lightweight
game-scale geometry. Placement rejects insufficient approach length, nearby
signs, and roadside positions that conflict with other lane centerlines. A HUD
diagnostic reports a rejected placement for the selected approach. These checks
are geometric safeguards, not a traffic-control engineering study.

## Standards and simplifications

The regulatory reference is the Federal Highway Administration's current
[MUTCD 11th Edition with Revision 1, Chapter 2B](https://mutcd.fhwa.dot.gov/pdfs/11th_Editionr1/Chapter2br1.pdf),
particularly §2B.28 (mandatory movement lane control) and §2B.30 (advance
intersection lane control). Sign face references use the FHWA
[Standard Highway Signs 2024 phased releases](https://mutcd.fhwa.dot.gov/kno-shs_2024-release-status/),
including Releases 1–4 containing the R3-7/R3-8 designs. FHWA indicates that
the full SHS 2024 publication is being completed in phases.

The implementation does not model engineering-selected advance distances,
sight distance, visibility studies, lane taper conditions, mounting/clear-zone
requirements, or exact printed dimensions. R3-8 uses simple vector arrows for
the effective movements rather than reproducing every FHWA arrow glyph and
combination exactly. It renders one roadside face rather than an overhead
installation. Automatic eligibility is intentionally limited to the lane
combinations above; the generated display should not be treated as
engineering-compliant traffic-control design.

## Workflow and lifecycle

The player selects a junction approach using the existing Approach Priority
tool. The settings panel can hide generated lane-use signs or restore Automatic
presentation. Desktop and mobile use the same controls. Changes participate in
road editor undo/redo. Segment splits remap endpoint-owned overrides, and network
pruning removes overrides whose approach no longer exists.

## Verification

Automated tests cover generated movement content and driver lane order, R3-7
eligibility, curved placement, unavailable movement sets, placement conflicts,
visibility independence from the lane graph, JSON round-trip, split remapping,
and desktop/mobile presentation controls. Browser-based visual review remains
necessary because automated tests cannot validate three-dimensional legibility
or placement in rendered intersections. Browser viewport emulation confirmed a
visible R3-8 face and its corresponding pavement arrow in
`artifacts/lane-use-signs-019-10-arrows.png`; this is not physical-device
verification.

The full Vitest run passed with one worker: 105 test files and 1,027 tests.
TypeScript, ESLint, Prettier, production build, and `git diff --check` passed.
The build retains the existing warning about bundles larger than 500 kB, and
Vitest emits the existing Three.js CommonJS deprecation warning.
