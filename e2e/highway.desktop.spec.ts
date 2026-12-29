import { expect, test } from '@playwright/test';
import {
    constructRoad,
    openCleanEditor,
    selectRoadTool,
    worldToCanvasPoint,
} from './support/editor';

test('builds a highway and changes its speed limit', async ({
    page,
}, testInfo) => {
    await openCleanEditor(page);
    await selectRoadTool(page, 'Highway');
    await constructRoad(
        page,
        testInfo,
        { x: -8, z: 0 },
        { x: 8, z: 0 },
        'highway',
        1,
    );

    await page.getByRole('button', { name: 'Signs', exact: true }).click();
    await page
        .getByRole('button', { name: 'Speed limit', exact: true })
        .click();
    const road = await worldToCanvasPoint(page, { x: 0, z: 0 });
    await page.mouse.move(road.x, road.y);
    await expect(page.getByText('This road: 55 mph.')).toBeVisible();

    await page.getByRole('button', { name: 'Raise speed limit' }).click();
    await page.mouse.click(road.x, road.y);
    await expect(page.getByText('This road: 30 mph.')).toBeVisible();

    await page.keyboard.press('Control+z');
    await page.mouse.move(road.x, road.y);
    await expect(page.getByText('This road: 55 mph.')).toBeVisible();
});
