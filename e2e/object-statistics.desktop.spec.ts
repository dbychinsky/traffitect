import { expect, test, type Page } from '@playwright/test';
import {
    collectBrowserErrors,
    constructRoad,
    inspectRoadNetwork,
    openCleanEditor,
    selectRoadRemovalTool,
    selectRoadTool,
    startAndObserveAutomaticTraffic,
    worldToCanvasPoint,
} from './support/editor';

test('inspects a road and an intersection and resets after removal', async ({
    page,
}, testInfo) => {
    test.setTimeout(120_000);
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    await page.getByRole('button', { name: 'Traffic flow overlay' }).click();

    // Construction keeps working while the overlay is on.
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: -8, z: 0 },
        { x: 12, z: 0 },
        'asymmetric-1-forward-2-backward',
        1,
    );
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: 4, z: 0 },
        { x: 4, z: 10 },
        'two-lane',
        3,
    );
    await page.getByRole('button', { name: 'Close Roads catalogue' }).click();
    await startAndObserveAutomaticTraffic(page, testInfo);

    const road = page.getByRole('region', { name: 'Road statistics' });
    const intersection = page.getByRole('region', {
        name: 'Intersection statistics',
    });
    await clickMap(page, { x: -4, z: 0 });
    await expect(road).toBeVisible();
    const flow = road.getByRole('status', { name: 'Flow efficiency' });
    await expect(flow).toHaveText(/^\d+%$/, { timeout: 30_000 });
    await expect(road.getByRole('term')).toHaveText([
        'Active vehicles',
        'Congested vehicles',
        'Average speed',
        'Average delay',
        'Throughput',
    ]);
    await expect(road.getByTestId('efficiency-line').first()).toBeAttached({
        timeout: 30_000,
    });
    await expect(road.getByRole('radio')).toHaveCount(5);
    await road.getByRole('radio', { name: 'Westbound' }).focus();
    await page.keyboard.press('ArrowDown');
    await expect(
        road.getByRole('radio', { name: 'Lane 1 (outer)' }),
    ).toBeChecked();
    await page.screenshot({ path: testInfo.outputPath('road-lane.png') });

    await clickMap(page, { x: 4, z: 0 });
    await expect(intersection).toBeVisible();
    await expect(road).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('intersection.png') });
    await clickMap(page, { x: -4, z: -8 });
    await expect(intersection).toHaveCount(0);
    // Without a tool, clicks inspected objects and never started a road.
    expect((await inspectRoadNetwork(page)).segments).toHaveLength(3);

    await clickMap(page, { x: 4, z: 0 });
    await expect(intersection).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(intersection).toHaveCount(0);

    // Without the side road, neither it nor the intersection exists.
    for (const [point, panel] of [
        [{ x: 4, z: 6 }, road],
        [{ x: 4, z: 0 }, intersection],
    ] as const) {
        await clickMap(page, point);
        await expect(panel).toBeVisible();
        await page.getByRole('button', { name: 'Undo last road' }).click();
        await expect(panel).toHaveCount(0);
        await page.getByRole('button', { name: 'Redo last road' }).click();
        await expect(panel).toHaveCount(0);
    }

    // The removal tool shortens the road instead of selecting it.
    const before = await inspectRoadNetwork(page);
    await selectRoadRemovalTool(page);
    await clickMap(page, { x: 4, z: 6 });
    await expect
        .poll(async () => (await inspectRoadNetwork(page)).lanes)
        .not.toEqual(before.lanes);
    await expect(road).toHaveCount(0);
    expect(browserErrors).toEqual([]);
});

async function clickMap(page: Page, point: E2ERoadPoint): Promise<void> {
    const { x, y } = await worldToCanvasPoint(page, point);
    await page.mouse.click(x, y);
}
