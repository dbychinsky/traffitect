import { expect, test } from '@playwright/test';
import {
    collectBrowserErrors,
    constructRoad,
    inspectRoadEditor,
    openCleanEditor,
    readExportedNetwork,
    reverseAsymmetricOrientation,
    selectConstructionShape,
    selectRoadTool,
    worldToCanvasPoint,
    type BrowserError,
} from './support/editor';

const ROAD_START: E2ERoadPoint = { x: -6, z: 0 };
const ROAD_END: E2ERoadPoint = { x: 6, z: 0 };

let browserErrors: BrowserError[] = [];

test.beforeEach(async ({ page }) => {
    browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
});

test.afterEach(() => {
    expect(browserErrors).toEqual([]);
});

test('A01 constructs a 1+2 asymmetric road', async ({ page }, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await selectConstructionShape(page, 'Straight construction');
    await expect(page.getByText('Forward 1 · Backward 2')).toBeVisible();

    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-1-forward-2-backward',
        1,
    );

    const network = await readExportedNetwork(page);
    expect(network.segments).toHaveLength(1);
    expect(network.segments[0]?.profile).toBe(
        'asymmetric-1-forward-2-backward',
    );
});

test('A02 constructs a 2+1 asymmetric road', async ({ page }, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await reverseAsymmetricOrientation(page);
    await expect(page.getByText('Forward 2 · Backward 1')).toBeVisible();

    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-2-forward-1-backward',
        1,
    );

    const network = await readExportedNetwork(page);
    expect(network.segments).toHaveLength(1);
    expect(network.segments[0]?.profile).toBe(
        'asymmetric-2-forward-1-backward',
    );
});

test('A03 constructs a 2+3 asymmetric road', async ({ page }, testInfo) => {
    await selectRoadTool(page, 'Five-lane road 2+3');
    await expect(page.getByText('Forward 2 · Backward 3')).toBeVisible();

    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-2-forward-3-backward',
        1,
    );

    const network = await readExportedNetwork(page);
    expect(network.segments).toHaveLength(1);
    expect(network.segments[0]?.profile).toBe(
        'asymmetric-2-forward-3-backward',
    );
});

test('A04 reverses the five-lane tool and constructs 3+2', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Five-lane road 2+3');
    await expect(page.getByText('Forward 2 · Backward 3')).toBeVisible();
    await reverseAsymmetricOrientation(page);
    await expect(page.getByText('Forward 3 · Backward 2')).toBeVisible();
    await expect
        .poll(async () => (await inspectRoadEditor(page)).selectedRoadProfile)
        .toBe('asymmetric-3-forward-2-backward');

    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-3-forward-2-backward',
        1,
    );

    const network = await readExportedNetwork(page);
    expect(network.segments).toHaveLength(1);
    expect(network.segments[0]?.profile).toBe(
        'asymmetric-3-forward-2-backward',
    );
});

test('A11 Undo and Redo restore the road network', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-1-forward-2-backward',
        1,
    );

    await page.getByRole('button', { name: 'Undo last road action' }).click();
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(0);

    await page.getByRole('button', { name: 'Redo last road action' }).click();
    const network = await readExportedNetwork(page);
    expect(network.segments).toHaveLength(1);
    expect(network.segments[0]?.profile).toBe(
        'asymmetric-1-forward-2-backward',
    );
});

test('A12 exports and imports a road network through the UI', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-1-forward-2-backward',
        1,
    );
    const exportedNetwork = await readExportedNetwork(page);

    await page.getByRole('button', { name: 'Collapse Traffic' }).click();
    await page.getByRole('button', { name: 'Network JSON tools' }).click();
    await page
        .getByRole('button', { name: 'Copy road network as JSON' })
        .click();
    await expect(
        page.getByRole('button', { name: 'Copy road network as JSON' }),
    ).toHaveText('Network copied');
    const clipboardJson = await page.evaluate(() =>
        navigator.clipboard.readText(),
    );
    expect(JSON.parse(clipboardJson)).toEqual(exportedNetwork);

    await page.getByRole('button', { name: 'Paste network JSON' }).click();
    await page
        .getByRole('textbox', { name: 'Network JSON' })
        .fill(clipboardJson);
    await page.getByRole('button', { name: 'Load network' }).click();

    const importedNetwork = await readExportedNetwork(page);
    expect(importedNetwork.segments).toHaveLength(1);
    expect(importedNetwork.segments[0]?.profile).toBe(
        'asymmetric-1-forward-2-backward',
    );
    expect(importedNetwork).toEqual(exportedNetwork);
});

test('A13 rejects an unsupported asymmetric profile transition', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: -6, z: 0 },
        { x: 0, z: 0 },
        'asymmetric-1-forward-2-backward',
        1,
    );
    await selectRoadTool(page, 'Two-lane road');

    const transitionStart = await worldToCanvasPoint(page, { x: 0, z: 0 });
    const transitionEnd = await worldToCanvasPoint(page, { x: 6, z: 0 });

    await page.mouse.click(transitionStart.x, transitionStart.y);
    await page.mouse.move(transitionEnd.x, transitionEnd.y);
    await expect
        .poll(async () => {
            const snapshot = await inspectRoadEditor(page);

            return {
                segmentCount: snapshot.segments.length,
                isPreviewValid: snapshot.draft?.isPreviewValid ?? null,
            };
        })
        .toEqual({ segmentCount: 1, isPreviewValid: false });
    await expect(
        page.getByText(
            'Unsupported geometry: unequal road profiles cannot be joined here, or the curve is too tight.',
        ),
    ).toBeVisible();
    await page.mouse.click(transitionEnd.x, transitionEnd.y);

    const network = await readExportedNetwork(page);
    expect(network.segments).toHaveLength(1);
    expect(network.segments[0]?.profile).toBe(
        'asymmetric-1-forward-2-backward',
    );
});
