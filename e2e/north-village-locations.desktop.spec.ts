import { expect, test } from '@playwright/test';
import {
    constructRoad,
    inspectTrafficSession,
    openCleanEditor,
    openGameModeMenu,
    selectRoadTool,
    startAndObserveAutomaticTraffic,
    loadNorthVillage,
    restartScenario,
    returnToSandbox,
} from './support/editor';

const LOCATION_LABELS: readonly string[] = [
    'Residential area',
    'Employment area',
    'Western external connection',
    'Eastern external connection',
];

test('shows, hides and restores North Village location presentation', async ({
    page,
}, testInfo) => {
    test.setTimeout(60_000);
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    await loadNorthVillage(page);

    await openGameModeMenu(page);
    const visibilityToggle = page.getByRole('checkbox', {
        name: 'Show traffic locations',
    });
    await expect(visibilityToggle).toBeChecked();
    await expectLocationLabels(page, true);
    await expect(page.locator('[aria-label$="road access"]')).toHaveCount(6);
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
                'north-village-locations-road-committed.png',
            ),
            previewPath: testInfo.outputPath(
                'north-village-locations-road-preview.png',
            ),
        },
    );
    await startAndObserveAutomaticTraffic(page, testInfo);
    await expect
        .poll(
            async () =>
                (await inspectTrafficSession(page)).scenarioDemand
                    ?.requestedTrips ?? 0,
        )
        .toBeGreaterThan(0);
    const demandBeforeToggle = (await inspectTrafficSession(page))
        .scenarioDemand;
    await page.screenshot({
        path: testInfo.outputPath('north-village-locations-overview.png'),
    });

    await openGameModeMenu(page);
    await visibilityToggle.uncheck();
    await expectLocationLabels(page, false);
    await expect(page.locator('[aria-label$="road access"]')).toHaveCount(0);
    const demandAfterToggle = (await inspectTrafficSession(page))
        .scenarioDemand;
    expect(demandAfterToggle?.requestedTrips).toBeGreaterThanOrEqual(
        demandBeforeToggle?.requestedTrips ?? 0,
    );
    expect(demandAfterToggle?.spawnedTrips).toBeGreaterThanOrEqual(
        demandBeforeToggle?.spawnedTrips ?? 0,
    );
    await page.screenshot({
        path: testInfo.outputPath('north-village-locations-hidden.png'),
    });

    await restartScenario(page);
    await openGameModeMenu(page);
    await expect(visibilityToggle).toBeChecked();
    await expectLocationLabels(page, true);
    await returnToSandbox(page);
    await openGameModeMenu(page);
    await expect(visibilityToggle).toHaveCount(0);
    await expectLocationLabels(page, false);
});

async function expectLocationLabels(
    page: import('@playwright/test').Page,
    isVisible: boolean,
): Promise<void> {
    for (const locationLabel of LOCATION_LABELS) {
        const label = page.getByText(locationLabel, { exact: true });
        if (isVisible) {
            await expect(label).toBeVisible();
        } else {
            await expect(label).toHaveCount(0);
        }
    }
}
