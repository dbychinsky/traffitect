import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
    collectBrowserErrors,
    loadNorthVillage,
    openCleanEditor,
    openTrafficWindow,
    restartScenario,
    returnToSandbox,
} from './support/editor';

test('counts an attempt only with the required traffic', async ({ page }) => {
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    const goals = page.getByRole('region', { name: 'Goals', exact: true });
    await expect(goals).toHaveCount(0);
    await loadNorthVillage(page);
    await expect(goals).toContainText('0 / 125');
    await expect(goals).toContainText('5:00');

    await page.getByRole('button', { name: 'Start simulation' }).click();
    await expect(goals).not.toContainText('5:00');
    await expect(goals.getByRole('status')).toHaveText(
        'Reach both goals at the same time.',
    );
    await openTrafficWindow(page);
    const intensity = page.getByRole('slider', { name: 'Traffic intensity' });
    await intensity.press('Home');
    await expect(goals.getByRole('status')).toContainText('does not count');

    await goals.getByRole('button', { name: /Try again/ }).click();
    await expect(goals.getByRole('status')).toHaveText(
        'Reach both goals at the same time.',
    );
    await expect(page.getByText('Normal', { exact: true })).toBeVisible();
    await restartScenario(page);
    await expect(goals).toContainText('5:00');
    await returnToSandbox(page);
    await expect(goals).toHaveCount(0);
    expect(browserErrors).toEqual([]);
});

test('completes the goals of an imported scenario', async ({
    page,
}, testInfo) => {
    test.setTimeout(240_000);
    const browserErrors = collectBrowserErrors(page);
    const file = JSON.parse(
        readFileSync('src/gameplay/scenarios/north-village.json', 'utf8'),
    ) as { scenario: Record<string, unknown> };
    file.scenario.goals = {
        completedTrips: 2,
        minimumEfficiency: 0.1,
        timeLimitSeconds: 120,
        trafficIntensity: 'normal',
    };
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Import and export' }).click();
    await page.getByLabel('Map file').setInputFiles({
        buffer: Buffer.from(JSON.stringify(file)),
        mimeType: 'application/json',
        name: 'short-goals.json',
    });
    const goals = page.getByRole('region', { name: 'Goals', exact: true });
    await expect(goals).toContainText('0 / 2');
    await page.getByRole('button', { name: 'Start simulation' }).click();
    await expect(goals.getByRole('status')).toHaveText(
        /^Goals reached in 1:0\d\.$/,
        { timeout: 200_000 },
    );
    await expect(goals.getByRole('img', { name: 'reached' })).toHaveCount(2);
    await page.screenshot({ path: testInfo.outputPath('completed.png') });
    expect(browserErrors).toEqual([]);
});
