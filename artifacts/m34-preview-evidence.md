# M3.4 Preview Evidence

## Confirmed root cause

The M3.3 renderer selected only committed geometry when the temporary candidate
network was invalid.
The proposed segment therefore disappeared even though the rejection was
intentional.

## Geometry measurements

The measurements use the existing M3.2 variable-curvature model.

| Turn        | Segment length | Result  | Transition length | Rejection             |
| ----------- | -------------: | ------- | ----------------: | --------------------- |
| 140 degrees |              4 | invalid |           4.08647 | boundary-intersection |
| 140 degrees |              5 | invalid |           5.10809 | boundary-intersection |
| 140 degrees |              6 | valid   |                 6 | none                  |
| 140 degrees |             12 | valid   |                 6 | none                  |

Shortening the invalid 140-degree transitions does not remove the boundary
intersection, so the transition-length selection was not changed.

## Canvas evidence

- `m34-invalid-preview.png` shows the red invalid proposal and the Russian
  rejection message.
- `m34-invalid-cancelled.png` shows committed geometry after cancellation.
- `m34-90-preview.png` and `m34-90-committed.png` cover preview and commit.
- `m34-133-preview.png` covers the 133-degree turn.
- `m34-140-long-preview.png` covers the long 140-degree turn.
- `m34-140-left-long-preview.png` covers the mirrored turn.
- `m34-consecutive.png` covers consecutive corners.
- `m34-140-short-correct.png` covers the short invalid turn.

Targeted Chromium checks reported zero console errors.
