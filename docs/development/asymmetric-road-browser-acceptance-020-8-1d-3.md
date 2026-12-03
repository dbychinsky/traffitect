# Asymmetric Road Browser Acceptance 020.8.1d.3

## Environment

- Branch: `develop/020-traffic-lights`
- Starting commit: `a74a32d2bf4a57c58d4d5652f2e1884e8685e2b7`
- Vite URL printed by the server: `http://localhost:5176/`
- Browser: Playwright browser tooling
- Viewport: 1201 x 522 CSS pixels
- App: actual game editor at `/`, not `/dev/asymmetric-geometry`

Ports 5173, 5174 and 5175 were occupied. The browser was opened at the actual
URL printed by Vite.

## Reproducible browser-tool script

The repository does not include the Playwright package or a Playwright test
runner. The following callback is for the existing Playwright browser tool's
`browser_run_code_unsafe` operation, which provides the active `page`.
It uses accessible catalogue/settings controls and real Canvas pointer input.
Run it on a fresh page after the app has loaded. It leaves the roads in the
editor for visual review.

```js
async (page) => {
    const constructed = [];
    const exportNetwork = async () =>
        JSON.parse(
            await page.evaluate(() => window.traffitect.exportNetwork()),
        );
    const construct = async (x1, y1, x2, y2, screenshotName) => {
        await page.mouse.click(x1, y1);
        await page.mouse.move(x2, y2);
        await page.waitForTimeout(300);
        await page.screenshot({
            path: `docs/development/images/${screenshotName}-preview.png`,
        });
        await page.mouse.click(x2, y2);
        await page.waitForTimeout(300);
        const network = await exportNetwork();
        constructed.push(network.segments.at(-1)?.profile ?? null);
    };

    await page.getByRole('button', { name: 'Roads' }).click();
    await page.getByRole('button', { name: /Three-lane road 1\+/ }).click();
    await construct(520, 260, 680, 260, 'asymmetric-acceptance-1+2');
    await page.screenshot({
        path: 'docs/development/images/asymmetric-acceptance-1+2-committed.png',
    });

    await page.getByRole('button', { name: 'Reverse asymmetry' }).click();
    await construct(390, 190, 520, 190, 'asymmetric-acceptance-2+1');

    await page.getByRole('button', { name: /Five-lane road 2\+/ }).click();
    await construct(680, 190, 810, 190, 'asymmetric-acceptance-2+3');
    await page.getByRole('button', { name: 'Reverse asymmetry' }).click();
    await construct(680, 350, 810, 350, 'asymmetric-acceptance-3+2');

    const network = await exportNetwork();
    return { constructed, segmentCount: network.segments.length };
};
```

For A11, click **Undo last road action**, read the export, click **Redo last
road action**, and read the export again.
The recorded counts were 3 after Undo and 4 after Redo.

For A12, open **Network JSON tools**, click **Paste network JSON**, fill the
**Network JSON** textbox with the string returned by
`window.traffitect.exportNetwork()`, and click **Load network**.
The recorded network retained all 6 segment profiles.
The export function is read-only; the import occurred through the visible UI.

For A13, select **Two-lane road**, click the existing asymmetric endpoint,
move the pointer to a new endpoint, and click it.
The recorded segment count remained 5 and the UI displayed:
`Unsupported geometry: unequal road profiles cannot be joined here, or the curve is too tight.`

## Results

| ID  | Result  | Recorded result                                                                                                                                                          |
| --- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A01 | PASS    | Built 1+2. Exported `asymmetric-1-forward-2-backward`. Preview and committed screenshots reviewed.                                                                       |
| A02 | BLOCKED | Reversed asymmetry, built 2+1. Exported `asymmetric-2-forward-1-backward`; committed geometry was not captured for comparison.                                           |
| A03 | BLOCKED | Built 2+3. Exported `asymmetric-3-forward-2-backward`; committed geometry was not captured for comparison.                                                               |
| A04 | BLOCKED | Reversed asymmetry, built 3+2. Exported `asymmetric-2-forward-3-backward`; committed geometry was not captured for comparison.                                           |
| A05 | BLOCKED | Curved 1+2 was previewed and committed, but the committed geometry was not captured for visual comparison.                                                               |
| A06 | NOT RUN | Existing asymmetric road continuation.                                                                                                                                   |
| A07 | NOT RUN | Continuation from the opposite endpoint.                                                                                                                                 |
| A08 | NOT RUN | Mixed-profile T-junction.                                                                                                                                                |
| A09 | NOT RUN | Mixed-profile four-way intersection.                                                                                                                                     |
| A10 | BLOCKED | Automatic traffic started through the Traffic panel. The isolated test network had 0 active vehicles after 5 seconds; traversal and junction behavior were not verified. |
| A11 | PASS    | Undo changed 4 segments to 3; Redo restored 4.                                                                                                                           |
| A12 | PASS    | UI import restored all 6 exported segment profiles.                                                                                                                      |
| A13 | PASS    | Unequal-profile two-road transition rejected; network unchanged and rejection message shown.                                                                             |
| A14 | NOT RUN | Road removal and rejection feedback.                                                                                                                                     |
| A15 | NOT RUN | Mobile portrait touch construction.                                                                                                                                      |
| A16 | NOT RUN | Mobile landscape touch construction.                                                                                                                                     |
| A17 | PASS    | Standard one-way two-lane road constructed and exported as `one-way-two-lane`.                                                                                           |

No browser runtime errors were observed.
One warning was reported: `THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.`
No defect was confirmed; no production fix or regression test was needed.

## Follow-up to the A03/A04 profile discrepancy

The later isolated Playwright Test suite reproduced the expected profiles:
A03 exported `asymmetric-2-forward-3-backward`, and A04 exported
`asymmetric-3-forward-2-backward`.

The earlier manual sequence carried orientation from A02 into A03.
The 2+1 selection from A02 remained reversed when the catalogue switched to the
five-lane family, because changing profile families intentionally preserves the
selected orientation.
Therefore that manual A03 exported 3+2.
The subsequent Reverse action switched it back to 2+3, which explains the
earlier A04 export.
This was acceptance-sequence state leakage, not a production profile reversal
defect.
The E2E scenarios use independent browser contexts and assert the profile
labels and exported identifiers.

## Screenshots

- [1+2 preview](./images/asymmetric-acceptance-1+2-preview.png)
- [1+2 committed](./images/asymmetric-acceptance-1+2-committed.png)
- [2+1 preview](./images/asymmetric-acceptance-a02-2+1-preview.png)
- [2+3 preview](./images/asymmetric-acceptance-a03-2+3-preview.png)
- [3+2 preview](./images/asymmetric-acceptance-a04-3+2-preview.png)
- [Curved 1+2 preview](./images/asymmetric-acceptance-a05-curved-preview.png)
- [Unsupported transition feedback](./images/asymmetric-acceptance-unsupported-preview.png)
- [Standard road preview](./images/asymmetric-acceptance-standard-preview.png)
- [Standard road committed](./images/asymmetric-acceptance-standard-committed.png)
- [Automatic traffic status](./images/asymmetric-acceptance-traffic-running.png)
