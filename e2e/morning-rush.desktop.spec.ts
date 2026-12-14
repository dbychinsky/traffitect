import { expect, test } from '@playwright/test';
import {
    constructRoad,
    openCleanEditor,
    readExportedNetwork,
    selectRoadTool,
    startAndObserveAutomaticTraffic,
} from './support/editor';

test('loads, edits and restarts Morning Rush without losing Sandbox roads', async ({
    page,
}, testInfo) => {
    await openCleanEditor(page);
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -4, z: -6 },
        { x: 4, z: -6 },
        'two-lane',
        1,
    );
    const sandbox = await readExportedNetwork(page);

    page.once('dialog', (dialog) => void dialog.dismiss());
    await page.getByRole('button', { name: 'Load Morning Rush' }).click();
    expect(await readExportedNetwork(page)).toEqual(sandbox);
    page.on('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Load Morning Rush' }).click();
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(9);
    const initial = await readExportedNetwork(page);
    await page.screenshot({ path: testInfo.outputPath('morning-rush.png') });
    await startAndObserveAutomaticTraffic(page, testInfo);

    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -4, z: 15 },
        { x: 4, z: 15 },
        'two-lane',
        10,
    );
    await page.getByRole('button', { name: 'Restart scenario' }).click();
    await expect.poll(() => readExportedNetwork(page)).toEqual(initial);
    await page.getByRole('button', { name: 'Return to Sandbox' }).click();
    await expect.poll(() => readExportedNetwork(page)).toEqual(sandbox);
});
