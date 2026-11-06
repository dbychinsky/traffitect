# M3.5 Local Connection Evidence

## Rendering source

Committed geometry is rendered from stable straight segment surfaces and local
degree-two transition surfaces.
The full-chain resolver remains available for validation and comparison only.

Preview keeps the current committed surfaces and adds an independent proposed
straight surface plus a local transition surface.
The proposed straight surface starts at the transition exit when a valid local
connection exists, avoiding duplicate preview pavement.

## Browser screenshots

- `m35-standalone-before-continuation.png`
- `m35-preview-90.png`
- `m35-committed-90.png`
- `m35-preview-140.png`
- `m35-committed-140.png`
- `m35-consecutive-preview.png`
- `m35-invalid-short.png`

The screenshots were captured from the real experimental editor with a
dedicated headless Chromium profile at `?roadCorners=variable`.
The browser scenario reported zero console errors.

The invalid short turn remained visible as a red proposed segment with the
Russian boundary-intersection message.

## Numeric regression coverage

- Standalone and straight continuation.
- 45, 90, 133, 140 degree turns.
- Mirrored left and right turns.
- Consecutive corners.
- Disconnected roads.
- Stable existing surfaces during preview.
- Stable previous transition after adding a second corner.
- Preview and committed local geometry equivalence.
- Invalid short connection and stable topology.
