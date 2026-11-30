# Contextual Editor UX 020.0

## Status

Milestone 020.0 is in progress on `develop/020-traffic-lights`, based on
`d152a1f` from `develop/019-mobile-support`. This document records the current
partial implementation and does not mark the milestone complete.

## Implemented

- The editor category rail uses the order Roads, Junctions, Signs, Markings, and
  Remove. Traffic Management was renamed to Junctions.
- Selecting Junctions displays available junction outlines using the same
  polygons produced by `createRoadRenderLayout`.
- Junction hit testing uses those polygons and deterministically selects the
  smallest containing polygon, with node ID as a tie-breaker.
- Hovered and selected junctions receive stronger outline treatments. Overlay
  lines do not intercept editor input.
- Junction tool cards remain disabled until an intersection is selected.
- Lane Connector and Approach Priority preserve the selected node when
  switching tools. Their existing domain stores and edit behavior remain
  authoritative.
- Junction selection is transient HUD state and does not change persistence,
  road geometry, routing, lane graph semantics, or traffic simulation.

## Not Implemented Yet

- Geometry-matched selection and contextual editing for roads, signs, and
  markings, including generated and manual signs.
- Selection halo states and deterministic overlap resolution for non-junction
  object types.
- Returning from every contextual editor to category-level selection without
  closing the category.
- Complete regression coverage for all requested editing, removal, construction,
  and mobile gesture scenarios.
- Desktop and mobile portrait/landscape browser acceptance with screenshots.
- Physical-device mobile acceptance.

These items must be completed and verified before 020.0 can be considered done.
020.1 Traffic Lights was implemented separately; it does not close these 020.0
items. See [Traffic Lights](../features/traffic-lights.md).

## Verification So Far

- Full Vitest suite passed with an extended timeout: 106 test files and 1,029
  tests. The default 5-second timeout caused one existing traffic-generator test
  to time out under concurrent validation; that test file passed separately.
- TypeScript, ESLint, Prettier check, production build, and `git diff --check`
  passed. The build reported the existing large-chunk advisory.
- Browser review covered desktop plus mobile-sized portrait (390 x 844) and
  landscape (844 x 390) viewports. The mobile HUD was forced through its stored
  preference; this was browser viewport emulation, not physical-device testing.
- Desktop interaction review constructed a test intersection, selected it,
  switched between Lane Connector and Approach Priority without reselecting,
  and captured the available, selected, and contextual-editor states.
- Screenshots are in `.playwright-mcp/020-0-desktop-junction-available.png`,
  `.playwright-mcp/020-0-desktop-junction-selected.png`,
  `.playwright-mcp/020-0-desktop-lane-connector.png`,
  `.playwright-mcp/020-0-desktop-approach-priority.png`,
  `.playwright-mcp/020-0-mobile-portrait-junctions.png`, and
  `.playwright-mcp/020-0-mobile-landscape-junctions.png`.
