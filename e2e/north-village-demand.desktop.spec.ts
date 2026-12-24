import { expect, test } from '@playwright/test';
import {
    constructRoad,
    inspectTrafficSession,
    openCleanEditor,
    selectRoadTool,
    startAndObserveAutomaticTraffic,
} from './support/editor';

test('edits live demand, resets defaults, and keeps road construction usable', async ({
    page,
}, testInfo) => {
    test.setTimeout(60_000);
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Load North Village' }).click();
    await expect(
        page.getByRole('button', { name: 'Restore Traffic demand' }),
    ).toBeVisible();
    await startAndObserveAutomaticTraffic(page, testInfo);

    await page.getByRole('button', { name: 'Restore Traffic demand' }).click();
    const residentialSlider = page.getByRole('slider', {
        name: 'Residential area to Employment area weight',
    });
    const westSlider = page.getByRole('slider', {
        name: 'Western external connection to Employment area weight',
    });
    await expect(residentialSlider).toHaveValue('50');
    await expect(westSlider).toHaveValue('20');
    await page.screenshot({
        path: testInfo.outputPath('north-village-demand-panel-expanded.png'),
    });

    const before = (await inspectTrafficSession(page)).scenarioDemand;
    await residentialSlider.press('End');
    await westSlider.press('Home');
    await expect(residentialSlider).toHaveValue('100');
    await expect(westSlider).toHaveValue('0');
    await expect
        .poll(
            async () => {
                const current = (await inspectTrafficSession(page))
                    .scenarioDemand;
                return (
                    (current?.requestedTrips ?? 0) -
                    (before?.requestedTrips ?? 0)
                );
            },
            { timeout: 20_000 },
        )
        .toBeGreaterThanOrEqual(10);
    const after = (await inspectTrafficSession(page)).scenarioDemand;
    const residentialBefore =
        before?.relationships.find(
            (relationship) =>
                relationship.relationshipId === 'residential-to-employment',
        )?.requestedTrips ?? 0;
    const residentialAfter =
        after?.relationships.find(
            (relationship) =>
                relationship.relationshipId === 'residential-to-employment',
        )?.requestedTrips ?? 0;
    const westBefore =
        before?.relationships.find(
            (relationship) =>
                relationship.relationshipId === 'west-to-employment',
        )?.requestedTrips ?? 0;
    const westAfter =
        after?.relationships.find(
            (relationship) =>
                relationship.relationshipId === 'west-to-employment',
        )?.requestedTrips ?? 0;
    expect(residentialAfter - residentialBefore).toBeGreaterThan(0);
    expect(westAfter - westBefore).toBe(0);

    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(
        page.getByText('Automatic traffic paused', { exact: true }),
    ).toBeVisible();
    await expect(residentialSlider).toHaveValue('100');
    await page.getByRole('button', { name: 'Resume', exact: true }).click();

    await page.getByRole('button', { name: 'Reset defaults' }).click();
    await expect(residentialSlider).toHaveValue('50');
    await expect(westSlider).toHaveValue('20');
    expect(
        (await inspectTrafficSession(page)).activeVehicles.length,
    ).toBeGreaterThan(0);
    await page.screenshot({
        path: testInfo.outputPath('north-village-demand-defaults.png'),
    });

    await residentialSlider.press('End');
    await expect(residentialSlider).toHaveValue('100');
    await page
        .getByRole('button', {
            exact: true,
            name: 'Collapse Traffic demand',
        })
        .click();
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -4, z: 15 },
        { x: 4, z: 15 },
        'two-lane',
        17,
        {
            committedPath: testInfo.outputPath(
                'north-village-demand-road-committed.png',
            ),
            previewPath: testInfo.outputPath(
                'north-village-demand-road-preview.png',
            ),
        },
    );
    await page.getByRole('button', { name: 'Restore Traffic demand' }).click();
    await expect(
        page.getByRole('slider', {
            name: 'Residential area to Employment area weight',
        }),
    ).toHaveValue('100');
    await page
        .getByRole('button', {
            exact: true,
            name: 'Collapse Traffic demand',
        })
        .click();

    await page.getByRole('button', { name: 'Stop spawning' }).click();
    const demandAtStop = (await inspectTrafficSession(page)).scenarioDemand;
    await page.waitForTimeout(1500);
    const demandAfterWaiting = (await inspectTrafficSession(page))
        .scenarioDemand;
    expect(demandAfterWaiting?.requestedTrips).toBe(
        demandAtStop?.requestedTrips,
    );
    expect(demandAfterWaiting?.spawnedTrips).toBe(demandAtStop?.spawnedTrips);
    await page.getByRole('button', { name: 'Restart scenario' }).click();
    await page.getByRole('button', { name: 'Restore Traffic demand' }).click();
    await expect(
        page.getByRole('slider', {
            name: 'Residential area to Employment area weight',
        }),
    ).toHaveValue('50');
    await expect(
        page.getByRole('slider', {
            name: 'Western external connection to Employment area weight',
        }),
    ).toHaveValue('20');
    await page.getByRole('button', { name: 'Return to Sandbox' }).click();
    await expect(
        page.getByRole('button', { name: 'Restore Traffic demand' }),
    ).toHaveCount(0);
});
