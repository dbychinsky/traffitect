# Traffitect — M5.2b: Seamless Junction Geometry & Curve Tangent Snapping

**Target:** `experiment/clipper2`  
**Depends on:** accepted M5.2a source-graph connectivity, atomic splitting, routing, Undo/Redo and pointer contracts.  
**Status:** implementation and browser acceptance complete; M5.2b remains
limited to editor geometry, rendering, markings, and source-graph invariants.

## 1. User problem and outcome

Real construction with magnetic snapping still leaves visible asphalt gaps, overlapping edges, discontinuous dashed markings, and sharp kinks where straight/cubic or cubic/cubic centerlines meet. Snapping must be both topologically correct **and** visually truthful.

An ordinary connected continuation should look continuous, with clean road borders and markings. A T/X junction should read as one coherent intersection rather than overlapping independent strips. Route overlays must follow the actual centerline. Avoid cosmetically covering defects with random overlapping asphalt patches.

**Acceptance:** via real Canvas construction, straight↔straight, straight↔curve, curve↔curve and endpoint-to-interior T/X junctions are clean at normal and close zoom. Preview and commit agree. Graph/routing/history invariants from M5.2a remain intact.

## 2. Investigation before changes

Inspect current repo implementation, M4–M5.2a documents, geometry helpers, road meshes, markings, snapping, RoadToolPanel, CityScene, route overlays, roadEditorTransaction, and store. Use screenshots from reproducible Canvas actions to classify faults separately:

- Centerline endpoint coordinates and tangent mismatch.
- Road surface polygon/mesh gaps or overlap.
- Border rendering and z-fighting.
- Dashed center markings restarting at each split.
- Overlay artifacts (not actual road geometry).

Write a short implementation plan with invariants and selected geometry technique before coding. Preserve source graph as authority; do not infer topology from rendered mesh intersections.

## 3. Curve tangent snapping (G0 + optional G1)

For a new cubic continuation at a confirmed existing endpoint, derive the outgoing tangent from the attached straight/cubic centerline. Offer **opt-in/clearly indicated smooth continuation** so the incoming and outgoing tangents are collinear and point consistently; adjust the cubic handle(s), not the confirmed snapped node. Distinguish:

- **G0:** endpoints coincide exactly.
- **G1:** tangent directions align at continuation, without necessarily equal derivative magnitudes.
- **C1 (not required):** derivative magnitudes match.

Use robust handle lengths based on segment size, guard near-zero tangents, very short curves and pathological self-intersections. Smooth continuation must be predictable in both directions (straight→cubic, cubic→straight, cubic→cubic) and cannot silently reshape previously committed roads. An explicit sharp turn or branch must remain possible; do not automatically smooth intersections with 3+ branches. Confirmed topology snap has higher priority than angle/tangent assistance.

Preview should show actual resulting curve and tangent cue when smooth alignment is active. No new compulsory multi-button workflow; keep Build UX simple. Allow user to disable assistance or intentionally make a corner with a documented existing/new modifier or small explicit toggle if necessary.

Do not silently impose G1 on ordinary T/X junction branches: many branches meet at non-tangential angles.

## 4. Road surface and junction meshing

Provide a deterministic, geometry-aware construction of visible asphalt at nodes:

- At degree-2 continuation, connect strip boundaries without seams, cracks, visible caps or unintentional width jumps.
- At degree-3/4 junction, merge incident road footprints (prefer existing polygon/Clipper2 facilities after reviewing their contracts), producing valid union/intersection geometry rather than transparent gaps or z-fighting overlap.
- Use correct tangent/normal near cubic ends and joins; handle varying road widths, acute angles and near-parallel incidents.
- Define join treatment (miter limit/bevel/round as appropriate) to prevent spikes and degenerate triangles.
- Distinguish a true source node from a mere visual crossing; don't merge asphalt into a navigable junction for nonconnected crossings as a side-effect of rendering.
- Preserve clean polygon winding, indices, triangulation, normals, layer heights and stable visuals across camera rotation/zoom.
- Keep road geometry calculations pure and testable; avoid rebuilding expensive meshes from pointer hover when unnecessary.
- If a nonconnected physical crossing overlaps spatially, document current visual behavior and do not secretly create routing connections.

Avoid a "paint over with bigger opaque square" fix. A junction patch is acceptable only if it comes from a principled footprint union with correct edge/border/marking rules and deterministic tests.

### M7.2a Geometry Consistency Policy

The editor uses one pure corridor sampling policy for cubic preview and compiled
pavement. Each sample retains its source parameter, exact cubic tangent, and
left/right width offsets. Cubic endpoints use the analytic endpoint tangent;
they do not use a secant between flattened samples.

At a degree-2 continuation with equal widths, G0 plus an explicitly enabled G1
continuation is required for a tangent-aligned outer edge. A sharp corner is a
valid intentional result when smooth continuation is disabled. Degree-3/4
junctions are not automatically smoothed.

Road widths remain source profile properties. When connected roads have
different widths, the canonical Clipper2 union defines the visible transition
boundary. M7.2a does not promise continuous outer edges and does not add an
implicit taper or automatic intersection patch. A future taper policy must be
introduced as explicit source or junction geometry rather than inferred from
rendered overlap.

## 5. Borders, dashed lines and markings

- Suppress/internalize border edges where roads meet; show only external road boundaries and intended intersection edges.
- Centerlines/dashes must follow true straight/cubic arc length; do not stretch dash spacing by sampling parameter t uniformly.
- Split a cubic or straight at a junction without arbitrary visible dash phase resets. Define deterministic per-path phase/termination, particularly when a center marking stops at an intersection.
- Markings must not cross a junction in a visually misleading way. Define sensible MVP rules (e.g. truncate center dashes before intersection interior, resume with consistent spacing outside); do not invent full traffic-signaling/lane rules.
- Avoid flickering overlays/z-fighting and tiny isolated line fragments. Upgrade/width changes should update borders and markings.
- Keep current route overlay legible and on top without participating in raycasts.

## 6. Preview = commit, UI feedback

Use the same shared geometry/snap decisions to render construction preview and committed result wherever feasible. If preview cannot perfectly show complex union, at minimum preview must correctly show snapped centerline, smooth tangent, junction footprint and valid/invalid state. Invalid joins must not look accepted. Confirmed snap point cannot move to satisfy cosmetic smoothing.

Preserve current native pointer ownership, stationary RMB cancellation vs drag, pointercancel/blur behavior, tool switching, Reset, markers and ground click routing contracts.

### Curve Magnetic Snapping Follow-up

- Curve endpoints use the shared M5.2a screen-space endpoint and centerline
  projection path. Endpoint snaps reuse source nodes, while interior snaps use
  the existing atomic split transaction and ordinary visual crossings remain
  disconnected.
- Curve angle assistance uses the attached road tangent as its frame for 0, 90,
  180, and 270 degree correction. During control-point selection it evaluates
  the cubic start tangent. During endpoint selection it evaluates the cubic
  endpoint tangent rather than the endpoint chord. The confirmed snap point is
  never moved. The preview exposes the attachment point, raw pointer ray,
  current tangent, corrected ray, and angle arc through a non-raycastable cue.
- Smooth continuation updates an active Curve preview immediately when its
  toggle changes. New handles can align to a snapped interior tangent, while
  self-intersecting automatic corrections fall back to the unsmoothed curve.
- Magnetic snapping can be disabled during construction. The store keeps the
  raw pointer position and immediately rebuilds the free preview without stale
  snap or angle assistance.

## 7. Source graph, closure and history invariants

M5.2b should be a rendering/editor-assistance stage, not a rewrite of M5.2a topology. Preserve stable IDs, atomic source splits, De Casteljau, deterministic router, cubic arc length, user waypoints, closure inheritance, Upgrade/Edit, road deletion and route-state normalization after Undo/Redo. A visual mesh rework must not affect graph reachability, length or selection unexpectedly. Ensure geometry-dependent caches invalidate after edits and Undo/Redo.

## 8. Regression-first automated tests

Capture RED reproductions before fixing. Add pure geometry tests with tolerances/invariants, plus scene-level checks:

1. G0 correctness and G1 tangent alignment at straight→curve and curve→curve continuations, both directions.
2. Intentional sharp corners and degree-3/4 branches are not forced smooth.
3. Degenerate handles, near-zero length, acute angles, differing widths, repeated curve splitting and near-parallel joins.
4. Footprint continuity: no holes/invalid polygons/self-intersections/spikes at valid connected junctions; deterministic output.
5. Road exterior border only (no internal seam at continuation/junction).
6. Dash spacing measured in world arc length; phase/termination rules survive split and Undo/Redo.
7. No false topology created at unconnected crossings; route unchanged where geometry-only edits occur.
8. Preview/commit agreement, snapping indicator, snapping disabled, Reset, Upgrade, closures and road deletion.
9. Pointer events, RMB, blur, pointercancel, tool changes and Route tool regressions.

Prefer geometric assertions over screenshot-only snapshots. Do not weaken tests or broaden production tolerances just to make artifacts disappear.

## 9. Mandatory Playwright browser acceptance

Start dev server and use Chromium with genuine Canvas pointer events, with test-only world/screen projection support if needed. Build and photograph:

- A: straight→straight continuation (180°).
- B: straight→curve smooth continuation.
- C: curve→curve smooth continuation.
- D: deliberate sharp corner (not smoothed).
- E: endpoint-to-interior straight T-junction, then cubic T-junction.
- F: cross junction via explicit joins, plus an unsnapped crossing control.
- G: repeated split, differing widths/Upgrade, Delete and Undo/Redo.
- H: routing through joined network, closures, snap on/off and RMB cancellation.

At each scenario capture before preview, after commit and close-up at useful camera scale. Inspect asphalt, both borders, dashes and route overlay for cracks, slivers, caps and z-fighting; assert source graph/route behavior for relevant cases. Record **PASS/FAIL** per scenario with screenshots/artifact paths and browser console errors. Avoid claiming that only verifying buttons or unit tests is full browser acceptance.

The Curve angular assistance follow-up uses real Canvas checks for Straight
reference behavior, Curve control-point and endpoint tangent correction,
preview/commit continuity, Magnetic snapping OFF during an active preview,
Smooth continuation toggling, and committed source graph invariants.
Screenshots are stored under `artifacts/`.

## 10. Verification, documentation and delivery

Run full Vitest, typecheck, lint, production build, targeted Prettier and `git diff --check`. Report unrelated existing repo-wide formatting, Three.js and bundle warnings separately.

Update roadmap, parity audit and appropriate geometry/snapping contracts to explain smooth-continuation mode, join and dash-phase policies, rendering caveats and acceptance evidence. Do not mark M6–M9 done.

Do not touch legacy worktree; do not implement vehicles, lanes/traffic logic, signaling or broad unrelated redesign. **No commit/push/merge of implementation without explicit approval.**

Final report: changed files, root causes, geometry design rationale, regression RED→GREEN, test totals, detailed Playwright PASS/FAIL and screenshots, before/after artifacts, performance implications, known limitations and concise manual acceptance steps.
