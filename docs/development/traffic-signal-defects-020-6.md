# Traffic Signal Defects 020.6

## Status

This iteration is incomplete and is not visual or safety acceptance.
Existing protected programs and the hidden manual editor remain unchanged.

## TL-01: Shared-lane heads

Open.
The current controller models protected connection-level phases.
The coordinator deliberately bypasses ordinary priority between signalized
approaches, so giving a permissive left turn the same green as conflicting
opposing through traffic would require additional admission semantics and
safety validation.
The existing protected behavior is retained rather than displaying a misleading
circular signal.

## TL-02: Directional ordering

Partially addressed.
Heads belonging to one lane are ordered by movement rather than connection ID.
The placement test checks left-to-right order using the incoming lane tangent.
Rotated and curved-road visual acceptance remains outstanding.

## TL-03: Straight arrows

Open.
The current heads control independent movements, so replacing a through arrow
with an ordinary circular green could imply permission for a red turn.
Signal grouping and admission semantics need to be resolved together.

## TL-04: Disconnected supports

Partially addressed.
Pole height and arm height now use the same support height, aligned with the
top of the signal housing.
This removes the independent vertical offsets in the geometry model.
The result has not received close-up visual acceptance.

## TL-05: Poles on roadways and crossings

Open.
The support search currently tests distance from signs and other supports but
does not validate compiled road surfaces or crossing geometry.
It also falls back to the preferred point when all candidates are obstructed.
A geometry-aware search and explicit placement diagnostics remain necessary.

## Browser evidence

A dedicated strict-port server on `127.0.0.1:19357` was opened with Playwright.
A two-lane crossing was imported and automatic traffic started.
The panel showed five active vehicles after ten seconds and no page errors.
The screenshot in the session temporary directory is
`traffic-0205-browser.png`.
It is a distant smoke screenshot, not a before-and-after visual comparison.
Complete-cycle observation and all requested visual scenarios remain open.
