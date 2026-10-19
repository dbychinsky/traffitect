# Traffitect — M3: Legacy Road Profiles, Materials, Lane Markings and Junction Presentation

**Status:** Implementation task; pending Codex execution and manual acceptance
**Repository:** `dbychinsky/traffitect`
**Branch:** `experiment/clipper2`
**Current worktree:** `D:\projects\traffitect-clipper2`
**Read-only legacy worktree:** `D:\projects\traffitect`
**Sequence:** M1 → M2 → M2.1 → M2.2 → **M3** → M4 cubic → M5 routing → lane graph → flows/intersection control → simulation → traffic presentation

## 1. Goal

Restore **existing legacy Traffitect road presentation and profile semantics**, rather than inventing another editor or unrelated features. The current Clipper2 compiler's one authoritative physical asphalt union, exact coverage contracts and atomic editing are mandatory. M3 is **presentation/semantic parity only**: explicit road profiles (including lane metadata and visual material roles), derived visible lane markings, and coherent junction treatment.

The intended result: Region 01 roads look like recognizable, differentiated local/wide/highway roads with readable markings, while all accepted geometric changes still produce one valid gap-free physical pavement union. Road widening/downgrading must update both appearance and lanes immediately. Do not restore legacy Boolean B1–B5 or individual overlapping road meshes.

## 2. Required first steps: inspect *actual* local old and new code

1. Read `AGENTS.md`, the **local** `docs/experiments/clipper2-legacy-feature-parity-audit.md`, `docs/experiments/clipper2-road-editor-roadmap.md`, M1/M2/M2.1/M2.2 tasks and tests, and relevant existing implementation. The GitHub branch may not include all local work; **local current code takes precedence** when it differs from published docs.
2. In the *read-only* legacy tree study actual profile declarations and semantics in `src/core/road-network/roadProfiles.ts`, source road types and real rendering/marking code in `src/presentation/scene/CityScene.tsx`, `src/presentation/scene/RoadEditorScene.tsx`, and related modules. Inspect rather than assume whether the legacy renderer actually had centerlines, road-edge markings, lane separators, highway material and junction marking rules. Record supported parity and meaningful absences.
3. Inspect current `src/geometry/legacyRoadNetworkAdapter.ts`, `src/editor/roadProfileCatalog.ts`, `src/geometry/roadGeometryTypes.ts`, `src/geometry/roadGeometryCompiler.ts`, `src/scene/compiledPavementGeometry.ts`, `src/scene/CityScene.tsx`, `src/state/roadEditorStore.ts`, and current simple Build/Upgrade/Edit UI.
4. Start by documenting a compact source-grounded semantic mapping of profile ID → width → directed/total lane count → lane width → material role → markings policy. State any legacy data field not recoverable from the source. **Do not claim that invented road markings are exact legacy parity**.
5. Verify that current published UI already defaults to Build + `local` (2 m), and that right-click cancel, middle-button orbit and wheel zoom still work. Preserve these UX decisions, and do not make Wide the default.
6. Review any observed visual shortcomings in the accepted Region 01 crossing network (long thin gaps and pointy corridor corners). **Do not silently broaden M3 into intersection Boolean redesign**. Separate true coverage errors from visually narrow valid non-road spaces.

## 3. Profile contract and backward compatibility

- Explicitly preserve existing editor profile IDs: `local` width `2`, `wide` width `4` (do **not** mutate their established geometry merely to align names).
- Preserve M1/M2 Region 01 namespaced legacy IDs: `region-01:legacy:local` width `1.2`, `region-01:legacy:wide` width `2.4`, and `region-01:legacy:highway` width `1.2`. Preserve original road identities and 7-node/6-segment authored start; do not replace with a fabricated different map.
- The M1 findings indicate local = two directional lanes, lane width `0.6`, total width `1.2`; wide = four lanes / total width `2.4`; highway = two lanes / width `1.2`, highway material. Validate all these against old source before implementing. Where new `local` 2 m and `wide` 4 m differ, choose an **explicit** new-profile lane policy and label it as current-profile policy, not copied legacy data.
- Add a typed layer for lane count/direction (not just a CSS label), lane width and material category. Keep lane/material metadata **separate from geometry width and Clipper2 input**. If extending `RoadProfile` directly, retain backward compatibility with existing fixtures/consumers; otherwise provide an explicit deterministic registry resolving metadata from profiles. Never make missing metadata silently change authoritative road width.
- Highway role in Region 01 must be visually distinguishable if source genuinely prescribes a different material. Do not introduce unsupported additional user-selectable legacy profiles, including a misleading `Highway 1.2 m` option, without a deliberate mapping policy.
- Stable IDs and deterministic transforms are a prerequisite for future M4 curves, M5 routing and directed lane graph. No runtime mutation of source records.

## 4. Pavement materials — single authoritative geometry

- Continue to render exactly one canonical physical pavement union from `compiledGeometry.produced/partitioned/triangles`. No legacy per-source full-road asphalt meshes or overlapping panels, no coplanar overlays used as fake coverage, no double-drawing on intersections.
- Derive visual material attribution from accepted source profiles + stable segment/junction provenance. If different materials require physically partitioned polygons, verify **independent exact lattice coverage** (one owned face per physical area: no missing regions and no overlapping road-material faces). Clearly define deterministic tie-breaking for overlapping corridors and mixed-material intersections (e.g. highway vs local). Avoid per-frame Boolean operations.
- If exact geometric material partitioning is not safely implementable at M3 scale, use a **single coherent asphalt material** for the entire accepted union, accompanied by clearly differentiated nonphysical edge/stripe styling where trustworthy, and document the deferred per-face material partition rather than violating coverage invariants.
- Preserve rendering and hit testing / selection / Upgrade / delete, original region scenery, scene camera and visible road preview.
- Avoid unnecessary z-fighting, unintentional fragment gaps, depth problems or per-road material discontinuities during upgrades.

## 5. Lane markings — derived, visual-only geometry

- Markings must come from immutable accepted source segments, profile lane metadata, and compiled source-piece / junction information; they are not asphalt ownership and never modify the source graph or create collision surfaces.
- Check old code for actual historic use of dashed centerline, separators, solid boundaries, highway markers and junction exceptions. Reproduce those rules where they exist; otherwise introduce only minimal legible markings needed to expose already-proven lane semantics and explicitly identify them as new presentation, not claimed parity.
- Width-relative offsets for lanes must be deterministic and based on each segment's actual metadata (including narrow 1.2 m legacy local/highway, not hardcoded 2/4 m assumptions). Directionality and center alignment should survive segment endpoint order reversal.
- **Trim/suppress visual stripes in junction footprints**, including T junctions, orthogonal crosses and acute diagonal crosses, so markings do not run across intersections or bleed into holes. Clip marking paths to the appropriate portions of the valid physical corridor where possible.
- Render line markings as thin nonauthoritative overlays with a small well-documented depth offset solely for visibility; never use z offsets to mask overlapping accepted asphalt meshes. Avoid z-fighting, floating stripes, overly dense dashes and stripes crossing terrain gaps.
- Account for road hover/selection/Upgrade without altering physical width or breaking pointer picking.
- Curved source segments are still unsupported until M4. Do not approximate curves as presentation-only straight lines.

## 6. Implementation discipline

- Prefer small pure deterministic functions and typed metadata/presentation modules, with React/Three used only as consumers. Do not couple rendering to the geometry compiler's exactness checks.
- Keep existing explicit simple UI: Build / Upgrade / Edit, default Build + Local 2 m, right-click cancel, middle-button orbit and wheel zoom; no new wide settings toolbar or extra controls unless absolutely necessary.
- Draw from existing `RoadNetwork` and `CompiledRoadGeometry`; do not create a competing legacy network/store or regenerate geometry from render shapes.
- Preserve all atomic transactions, error diagnostics, stable IDs, undo/redo, source profile selection and typed unsupported behavior.
- Zero changes to legacy worktree. No work on M4/M5/simulation/vehicles/UI analytics.

## 7. Automated regression coverage

Create targeted Vitest checks for:

1. Profile mapping for legacy `local`, `wide`, `highway` (width, directional lane counts, material) and current `local`/`wide`, including absent/unknown metadata handling.
2. Deterministic metadata/marking generation across source record insertion order and reversed segment endpoints; consistent stripe count/position on 1.2, 2, 2.4 and 4 m corridors.
3. Region 01 initial six segments and mixed legacy/current roads; build new Local profile by default.
4. Upgrade local→wide→local while preserving physical geometry acceptance and updating markings/material without stale copies; selections and deletes cleanly remove markings.
5. Marking trim/exclusion at endpoint, T, 90° and diagonal/acute junctions, no marking paths through holes, and proper visibility over authoritative asphalt.
6. Mixed-profile material ownership / overlap priority, exact independent `REQUIRED` / `PRODUCED` / `PARTITIONED` union area and, **if material partitions exist**, zero partition overlap/missing difference using exact integer predicates.
7. Existing Phase 3 grid, loop, close intersections; M2.1 upgrade; M2.2 exact 11-node/8-segment crossing with holes, 15°/10°/5° crossings; thin triangle positive-area-loss guard.
8. Atomic rejection and history: failed add or Upgrade does not mutate accepted source, pavement, visual presentation snapshot or history state.

Keep tests focused and deterministic; use actual implementations rather than snapshots that simply bless bad geometry.

## 8. Browser manual acceptance: user completes after Codex

Use the new worktree app, typically `http://127.0.0.1:5180/`, not old 5173.

- [ ] Region 01 loads with the same 7 nodes/6 source roads, scenery and camera. Existing old source road widths do not jump from 1.2/2.4 to 2/4.
- [ ] Legacy local, wide and highway semantics are visibly distinguishable where actually supported by source data; markings stay readable when zooming.
- [ ] New Build defaults to Local 2 m; after switching Wide 4 m, preview and accepted surface/markings agree.
- [ ] Upgrade modifies an existing road only when Upgrade mode is used; changing dropdown during Build or Edit does not widen an already accepted road.
- [ ] Junctions and sharp crosses show sensible stripe endings, not continuous dashes across an intersection, and there are no real pavement holes/double surfaces.
- [ ] M2.1 central Upgrade, M2.2 diagonal crossing and repeat transitions still work.
- [ ] Delete / undo / redo / select / hover remain correct; one right click cancels ongoing Build without a browser menu, middle mouse still orbits, scroll zooms.
- [ ] If an invalid edit occurs, the previous accepted render remains and diagnostic persists.

If visual artifacts occur, capture screenshots and relevant network snapshot, and describe them precisely. Do not auto-declare acceptance based only on unit tests.

## 9. Commands, safety and delivery

- Work **only** in `D:\projects\traffitect-clipper2`, branch `experiment/clipper2`. The old worktree `D:\projects\traffitect` must remain read-only. Preserve all existing local tracked and untracked changes.
- Read task through `git fetch origin` and `git show origin/experiment/clipper2:docs/tasks/clipper2-m3-profiles-materials-markings.md`. **Never** pull/merge/reset/clean/stash/switch branches. Do not commit/push code changes.
- Do not run Playwright or full E2E. Run targeted and full Vitest, `npm run typecheck`, `npm run lint`, `npm run build`, Prettier check on touched files and `git diff --check`. If local scripts differ, adapt and report exact command/output.
- Update the **local** parity audit and roadmap with source-grounded M3 outcomes, known source/presentation differences, any deferred material partition, and a truthful manual acceptance checklist. Do not overwrite existing roadmap notes or pretend M3 was browser-tested.
- Produce a **complete final report in Russian**: current-versus-legacy source findings; implemented files/architecture; precise profile and material mapping; which markings are legacy parity vs new minimal presentation; geometrical invariants; automated checks with counts; manual steps and known limitations; actual git state. Print the whole report.
- Copy that **identical full Russian report** to the Windows clipboard using PowerShell `Set-Clipboard`. Verify the full `Get-Clipboard -Raw` output matches, including Cyrillic and paragraph structure. State whether verification succeeded, or provide the actual failure. Avoid clipboard truncation, placeholders or summaries.

**Definition of done:** source-grounded profile and road appearance semantics implemented in the current single-union architecture; tests green; prior geometry/editing unaffected; accurate report and clipboard verified. Manual browser acceptance remains separate.
