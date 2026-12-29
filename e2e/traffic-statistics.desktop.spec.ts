import { expect, test, type Page } from '@playwright/test';
import {
    collectBrowserErrors,
    constructRoad,
    inspectTrafficSession,
    loadNorthVillage,
    openCleanEditor,
    restartScenario,
    selectRoadTool,
    startAndObserveAutomaticTraffic,
} from './support/editor';

test('shows live statistics in North Village through pause, road edit and restart', async ({
    page,
}, testInfo) => {
    test.setTimeout(120_000);
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    await loadNorthVillage(page);

    await page.getByRole('button', { name: 'Open traffic statistics' }).click();
    await expect(
        page.getByText('Start traffic to collect statistics.'),
    ).toBeVisible();
    await expect(page.getByText('No history yet')).toBeVisible();

    await startAndObserveAutomaticTraffic(page, testInfo);
    await expect(
        page.getByRole('status', { name: 'Traffic flow efficiency' }),
    ).toHaveText(/^\d+%$/);
    await expect(page.getByTestId('efficiency-line')).toHaveCount(1, {
        timeout: 30_000,
    });
    await expect
        .poll(async () => Number(await readMetric(page, 'Completed trips')), {
            timeout: 60_000,
        })
        .toBeGreaterThan(0);

    await page.getByRole('button', { name: 'Pause simulation' }).click();
    await expect(page.getByText(/Simulation paused/)).toBeVisible();
    // The last update after a pause can still be due for one interval.
    await page.waitForTimeout(1500);
    const pausedStatistics = await readStatistics(page);
    await page.waitForTimeout(2500);
    expect(await readStatistics(page)).toBe(pausedStatistics);
    expect(await readMetric(page, 'Active vehicles')).toBe(
        String((await inspectTrafficSession(page)).activeVehicles.length),
    );
    await page.screenshot({
        path: testInfo.outputPath('traffic-statistics-paused.png'),
    });

    const completedTrips = await readMetric(page, 'Completed trips');
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -4, z: 15 },
        { x: 4, z: 15 },
        'two-lane',
        17,
    );
    await page.waitForTimeout(1500);
    expect(await readMetric(page, 'Completed trips')).toBe(completedTrips);
    await expect(page.getByTestId('efficiency-line')).toHaveCount(1);

    await restartScenario(page);
    await expect(
        page.getByText('Start traffic to collect statistics.'),
    ).toBeVisible();
    expect(await readMetric(page, 'Completed trips')).toBe('0');
    await expect(page.getByTestId('efficiency-line')).toHaveCount(0);
    expect(browserErrors).toEqual([]);
});

test('moves and collapses the statistics window in Sandbox', async ({
    page,
}, testInfo) => {
    await openCleanEditor(page);
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -8, z: 0 },
        { x: 8, z: 0 },
        'two-lane',
        1,
    );
    await startAndObserveAutomaticTraffic(page, testInfo);
    await page
        .getByRole('button', { name: 'Restore Traffic statistics' })
        .click();
    await expect
        .poll(async () => readMetric(page, 'Active vehicles'))
        .not.toBe('0');

    const panel = page.getByRole('region', {
        name: 'Traffic statistics',
        exact: true,
    });
    const before = await panel.boundingBox();
    const heading = await page
        .getByRole('heading', { name: 'Traffic statistics' })
        .boundingBox();
    if (before === null || heading === null) {
        throw new Error('Expected statistics window bounds.');
    }
    await page.mouse.move(heading.x + 5, heading.y + 5);
    await page.mouse.down();
    await page.mouse.move(heading.x + 325, heading.y + 25, { steps: 5 });
    await page.mouse.up();
    await expect
        .poll(async () => (await panel.boundingBox())?.x)
        .toBeCloseTo(before.x + 320, 0);

    await page.reload();
    await expect(panel).toBeVisible();
    await expect
        .poll(async () => (await panel.boundingBox())?.x)
        .toBeCloseTo(before.x + 320, 0);
    await page
        .getByRole('button', { name: 'Collapse Traffic statistics' })
        .click();
    await expect(page.getByText('Average trip time')).toHaveCount(0);
});

test('selecting Junctions in North Village keeps the editor running', async ({
    page,
}) => {
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    await loadNorthVillage(page);
    await page.getByRole('button', { name: 'Junctions', exact: true }).click();

    await expect(
        page.getByText('Tap or click an intersection on the map to select it.'),
    ).toBeVisible();
    await expect(page.locator('canvas')).toBeVisible();
    expect(browserErrors).toEqual([]);
});

async function readMetric(page: Page, label: string): Promise<string> {
    return page
        .getByRole('region', { name: 'Traffic statistics', exact: true })
        .getByRole('term')
        .filter({ hasText: label })
        .locator('+ dd')
        .innerText();
}

async function readStatistics(page: Page): Promise<string> {
    return page
        .getByRole('region', { name: 'Traffic statistics', exact: true })
        .innerText();
}
