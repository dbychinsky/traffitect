import { expect, test } from '@playwright/test';
import {
    constructRoad,
    openCleanEditor,
    readExportedNetwork,
    selectRoadTool,
    worldToCanvasPoint,
} from './support/editor';

test('rejects a road that joins another road at a sharp angle', async ({
    page,
}, testInfo) => {
    await openCleanEditor(page);
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -14, z: 0 },
        { x: 14, z: 0 },
        'two-lane',
        1,
    );
    const initial = await readExportedNetwork(page);

    const start = await worldToCanvasPoint(page, { x: -10, z: 0 });
    const sharpEnd = await worldToCanvasPoint(page, { x: 10, z: 5 });
    await page.mouse.click(start.x, start.y);
    await page.mouse.move(sharpEnd.x, sharpEnd.y);
    await expect(
        page.getByText('Roads must meet at an angle of at least 20 degrees.'),
    ).toBeVisible();
    await page.mouse.click(sharpEnd.x, sharpEnd.y);
    expect(await readExportedNetwork(page)).toEqual(initial);
    await testInfo.attach('sharp-junction-rejected', {
        body: await page.screenshot(),
        contentType: 'image/png',
    });

    const wideEnd = await worldToCanvasPoint(page, { x: 0, z: 10 });
    await page.mouse.move(wideEnd.x, wideEnd.y);
    await page.mouse.click(wideEnd.x, wideEnd.y);
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(3);
});
