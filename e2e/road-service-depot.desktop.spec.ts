import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
    collectBrowserErrors,
    constructRoad,
    inspectDepots,
    openCleanEditor,
    readExportedNetwork,
    selectRoadRemovalTool,
    selectRoadTool,
    worldToCanvasPoint,
} from './support/editor';

const DEPOT_POINT = { x: 0, z: -4 };

test('places, connects, removes, and restores a depot', async ({
    page,
}, testInfo) => {
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -12, z: 0 },
        { x: 12, z: 0 },
        'two-lane',
        1,
    );
    const network = await readExportedNetwork(page);

    await page.getByRole('button', { name: 'Service', exact: true }).click();
    await expect(
        page.getByRole('button', { name: 'Road service depot' }),
    ).toHaveAttribute('aria-pressed', 'true');
    const notice = page.getByTestId('road-edit-notice');
    await moveTo(page, { x: 0, z: -14 });
    await expect(notice).toContainText('beside a road');
    await page.screenshot({ path: testInfo.outputPath('invalid.png') });
    await clickAt(page, { x: 0, z: -14 });
    expect(await inspectDepots(page)).toEqual([]);

    await moveTo(page, DEPOT_POINT);
    await expect(notice).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('valid.png') });
    for (let press = 0; press < 6; press += 1) await page.keyboard.press('r');
    await expect(notice).toContainText('beside a road');
    await page.getByRole('button', { name: 'Face the road' }).click();
    await expect(notice).toHaveCount(0);
    await page.keyboard.press('Shift+R');
    await clickAt(page, DEPOT_POINT);
    await expect.poll(() => inspectDepots(page)).toHaveLength(1);

    const [depot] = await inspectDepots(page);
    expect(depot.rotationRadians).toBeCloseTo(Math.PI - Math.PI / 12);
    expect(depot.driveways).toEqual(
        ['entrance', 'exit'].map((kind) => ({
            kind,
            segmentId: network.segments[0].id,
        })),
    );
    expect(await readExportedNetwork(page)).toEqual(network);

    // A straight depot shows the model without the rotation of the first one.
    await page.keyboard.press('Control+z');
    await expect.poll(() => inspectDepots(page)).toEqual([]);
    await page.getByRole('button', { name: 'Face the road' }).click();
    await clickAt(page, DEPOT_POINT);
    await expect.poll(() => inspectDepots(page)).toHaveLength(1);
    await page.keyboard.press('Escape');
    await page.screenshot({ path: testInfo.outputPath('placed.png') });
    const placed = await inspectDepots(page);

    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    await page.getByRole('button', { name: 'Remove depot' }).click();
    await moveTo(page, DEPOT_POINT);
    await page.screenshot({ path: testInfo.outputPath('removal.png') });
    await clickAt(page, DEPOT_POINT);
    await expect.poll(() => inspectDepots(page)).toEqual([]);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => inspectDepots(page)).toEqual(placed);
    await page.getByRole('button', { name: 'Redo' }).click();
    await expect.poll(() => inspectDepots(page)).toEqual([]);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => inspectDepots(page)).toEqual(placed);

    // The depot is no part of the road: it stays and only loses its access.
    await selectRoadRemovalTool(page);
    await clickAt(page, { x: -1, z: 0 });
    await expect
        .poll(async () => (await inspectDepots(page))[0]?.driveways.length)
        .toBeLessThan(2);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => inspectDepots(page)).toEqual(placed);
    expect(browserErrors).toEqual([]);
});

test('saves and loads a map with a depot', async ({ page }, testInfo) => {
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    await selectRoadTool(page, 'Four-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -12, z: 0 },
        { x: 12, z: 0 },
        'four-lane',
        1,
    );
    await page.getByRole('button', { name: 'Service', exact: true }).click();
    await clickAt(page, { x: 0, z: -5 });
    await expect.poll(() => inspectDepots(page)).toHaveLength(1);
    const placed = await inspectDepots(page);

    await page.getByRole('button', { name: 'Import and export' }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export roads' }).click();
    const path = await (await downloadPromise).path();
    const buffer = await readFile(path);

    await openCleanEditor(page);
    expect(await inspectDepots(page)).toEqual([]);
    await page.getByRole('button', { name: 'Import and export' }).click();
    await page.getByLabel('Map file').setInputFiles({
        buffer,
        mimeType: 'application/json',
        name: 'map.json',
    });
    await expect.poll(() => inspectDepots(page)).toEqual(placed);
    const { x, y } = await worldToCanvasPoint(page, { x: 0, z: -2 });
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -500);
    await expect
        .poll(
            async () => (await worldToCanvasPoint(page, { x: 3, z: -2 })).x - x,
        )
        .toBeGreaterThan(70);
    await page.screenshot({ path: testInfo.outputPath('loaded.png') });
    expect(browserErrors).toEqual([]);
});

async function moveTo(
    page: Page,
    point: { readonly x: number; readonly z: number },
): Promise<void> {
    const { x, y } = await worldToCanvasPoint(page, point);
    await page.mouse.move(x, y);
}

async function clickAt(
    page: Page,
    point: { readonly x: number; readonly z: number },
): Promise<void> {
    const { x, y } = await worldToCanvasPoint(page, point);
    await page.mouse.click(x, y);
}
