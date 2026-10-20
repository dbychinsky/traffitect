# Traffitect — M7.1 Editor UX Redesign Contract

**Branch:** `experiment/clipper2`  
**Status:** specification, implementation pending  
**Depends on:** M4–M7 road construction, smart snapping, routing, lane graph and traffic/signal inspection.

## 1. Problem and product principles

The current RoadToolPanel exposes Build, Upgrade, Edit, Route, Traffic, lane debug, snapping, smooth continuation, road closure and traffic diagnostics at nearly equal priority. Players cannot infer what to click next, what a colored marker means, or why a route is unreachable. Technical state leaks into player controls.

**Goal:** the editor should communicate three jobs: **Build roads → Inspect connections/routes → Inspect and manage traffic.** Keep the 3D map dominant, controls contextual, and primary actions obvious. Preserve functional M4–M7 behavior; redesign its presentation and input affordances, not routing or simulation algorithms.

This stage must **NOT** introduce automatic road intersections. Existing explicit endpoint and endpoint-to-interior topology rules remain authoritative until M7.2. Do not silently connect visually intersecting segments or misrepresent them as connected.

## 2. Preparation: audit and plan

Inspect live components, Zustand state, CityScene pointer handling, mode transitions, M5 route UX, M6 LaneDebugOverlay, M7 Traffic panel, keyboard support and tests. Identify all existing controls, visible states, state ownership, accessibility concerns and invariants. Before implementation produce:
- Existing → proposed control map (including hidden debug options).
- User flow map for Build, Route inspection and Traffic inspection.
- State-transition diagram, empty/selected/error/completed behaviors.
- Responsive layout and accessibility notes.

Treat prior visual mockups as **conceptual direction**, not a required promise of assets, buildings, automobiles, simulated speeds, minimap or play controls. Do not invent gameplay data for the UI.

## 3. Information architecture

Primary navigation has just three clearly named tasks:

1. **Build** — build and modify roads.
2. **Routes** — optional road-network diagnostic (NOT manual routing for vehicles).
3. **Traffic** — inspect demand flows, junction signal plans and manual phase time from M7.

Choose one active primary mode. Preserve internally separate Build/Upgrade/Edit behavior where needed, but expose Upgrade/Delete/Edit as contextual actions after road selection; provide visible entry to selection from Build. Do not bury critical operations entirely in hover-only controls.

A compact persistent toolbar may contain Undo, Redo and Help; Reset editor is a secondary destructive action with confirmation or comparable misclick protection, not a prominent primary action. Move Lane Debug and developer-only IDs behind an optional diagnostics disclosure. Closures belong to Routes network diagnostics or a clearly labeled road action, not mixed into unrelated construction controls.

## 4. Build flow

Default simple controls:
- Straight / Curve, visibly selected.
- Road type.
- Magnetic snapping (brief plain-language tooltip and clear on/off).
- Smooth continuation only while Curve is active; explain that it aligns the join tangent, not just endpoint coordinates.
- Contextual road actions on selection: Upgrade, Edit (where supported), Delete, Close/Open if appropriate.

At each construction phase show **one** actionable instruction tied to the next expected click (start, bend/control point, end/commit, or invalid construction). Show concise on-canvas pointer cue and valid/invalid connection colors without relying on color alone. Existing angle/tangent guide should remain. Escape/RMB cancellation and camera gestures keep their M4 contracts. Explain optional keyboard shortcuts discoverably.

## 5. Routes flow and unreachable explanations

Routes is optional **inspection**, not a required vehicle-routing game mechanic. Primary journey: click first road → click another road → see the source-graph route and clearly labeled distance; additional clicks extend through chosen control points; click empty ground completes; Clear resets. Retain M5 progressive semantics and M7 route-picking fix (road surface selects a deterministic nearest source endpoint), noting that clicks are mapped to endpoints, not arbitrary intermediate positions.

Present minimal status with understandable start/end markers, highlighted path and short next-action instructions. Do not expose technical node/segment IDs by default.

When unreachable, distinguish **only causes provable from state**:
- Different connected components: "These roads are not connected." Explain current explicit snapping rule and optionally highlight disconnected source endpoints or visually crossing locations.
- Closed segment blocks viable route: "A road closure blocks this route" only when verified by a counterfactual route on the same graph ignoring closures.
- Otherwise: "No route available" with a neutral reason; do not guess.

Provide a non-raycastable amber disconnected-crossing indication where derivable, without false green connections or source mutations. Keep developer component IDs in diagnostics only.

## 6. Traffic flow and signals

Traffic panel presents existing M7 **requested demand (vehicles/hour)** and manual signal inspection, not real cars, measured travel times, congestion, queue sizes or actual speeds. Use human-readable labels for junctions, flow, active phase, permitted/blocked movements, manual time and diagnostics.

Place demand and signal controls in progressive disclosure: overview → click junction → details/phase time. Disable unavailable actions with helpful explanations. Overlay legend labels requested flow vs permitted movements; overlays never intercept clicks. If traffic data cannot be derived, show useful empty state rather than fabricated numbers.

Keep M6 Lane Debug accessible only via developer/advanced disclosure, with explicit indication that it is a technical diagnostic overlay.

## 7. Layout, responsive and accessibility

Use a coherent dark visual system consistent with current application; compact top navigation and contextual side panel; leave map the dominant area. No full-screen permanent overlay or crowded right panel. Responsive behavior on narrower screens (collapsible panel, horizontal control overflow handling, no clipped labels).

Keyboard navigation and visible focus for buttons, toggles and dialogs; semantic landmarks/labels; `aria-pressed` or equivalent selected-mode semantics; accessible switches; state change announcements via concise live regions; non-color status cues; sufficient text/indicator contrast; reduced motion support for animations if used. Avoid tiny hit targets. Mouse and touch/pointer hover should not be the sole way to perform primary tasks.

## 8. Architecture and regression guardrails

Do not duplicate road, route or traffic state; reuse Zustand/actions. Prefer one explicit high-level navigation state mapped to existing tools with deterministic cleanup. No stale route/snap markers, route selection or Traffic junction inspection after mode switching, Undo/Redo, Delete, Reset, closures or topology changes. Preserve:
- M4 pointer ownership, one-shot stationary RMB cancellation, RMB drag, Escape, blur, pointercancel and camera gestures.
- M5 source routing and route marker/overlay non-raycastability.
- M5.2 smart snapping and curve angle/tangent guidance.
- M6 directed lane graph, IDs, debug overlay and routing.
- M7 flow assignment and signal plans, time querying and overlays.

Do not add mock application state to production or replace pure algorithms.

## 9. UX tests (regression-first)

First capture failing states before changes. Cover:
1. Primary mode navigation and cleanup between Build, Routes, Traffic.
2. Straight vs Curve conditional Smooth continuation; Magnetic OFF/ON; valid/invalid construction instruction.
3. Road selection and contextual actions, Upgrade, Edit, Delete, closure and undo/redo.
4. Route surface clicks, further waypoints, ground completion, clear and unreachable explanations with evidence.
5. Different connected components, unsnapped visual crossing and closed road diagnostics; never a fabricated junction.
6. Traffic junction inspection, manual phase time, desired-flow labels, empty/invalid plans.
7. Lane Debug advanced disclosure and overlay cleanup.
8. Reset/editor empty state; transient marker cleanup.
9. Keyboard/focus/accessible state; narrow viewport and no clipped tabs.
10. No regression in source graph, lane routes, closures, signals and pointer event propagation.

## 10. Browser acceptance via Playwright

Run real user interactions with Chromium and the actual 3D Canvas:
A. Build Straight then Curve with snap and Smooth toggle; preview guide/cancellation.
B. Select existing road and perform available contextual action plus Undo/Redo.
C. Routes from road-surface clicks and progressive extension/ground completion; overlay persists correctly.
D. Construct deliberate unsnapped crossing: show provable disconnected explanation; construct real snapped T junction: route succeeds.
E. Closure-induced unreachable where provable, then restored route.
F. Traffic overview, select real junction, inspect phase at two time points and overlay permissions.
G. Toggle advanced Lane Debug and verify interaction isolation; Reset and empty state.
H. Keyboard-only panel navigation, focus/contrast checks and narrow-width screenshot.

Use structured state assertions and screenshots for major states, not just button existence. Report PASS/FAIL for A–H; 0 application console errors, known Three.js warnings separately.

## 11. Verification and deliverables

Run full Vitest, focused UX suite, typecheck, lint, build, targeted Prettier, and `git diff --check`. Document accessibility findings and responsive screenshots. Update roadmap/parity audit and relevant UX notes. Note known repository-wide formatting and build warnings without unrelated cleanup.

Provide screenshots of Build/Routes/Traffic, mode-specific states and errors, list of removed/relocated controls, actual revised user flows, test results, Playwright evidence and known limitations. Do not mark M7.2 or M8/M9 complete.

**No commit/push/merge of implementation without user permission.** Do not touch legacy worktree or rewrite unrelated geometry/routing algorithms.

## 12. Acceptance definition

A player can build a road, inspect a route, and understand a junction signal without knowing graph node IDs or interpreting debug controls. At every step the next action is clear, and statuses are grounded in actual graph/traffic state. The game makes no claims about moving vehicles or measured congestion before M8/M9, and does not auto-join crossings until M7.2.
