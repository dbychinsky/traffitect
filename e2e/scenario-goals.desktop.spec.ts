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

test('keeps the goal progress while the player experiments', async ({
    page,
}) => {
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    const goals = page.getByRole('region', { name: 'Goals', exact: true });
    await expect(goals).toHaveCount(0);
    await loadNorthVillage(page);
    await expect(goals).toContainText('0 / 125');
    await expect(goals).not.toContainText('Time left');

    await page.getByRole('button', { name: 'Start simulation' }).click();
    const time = goals.getByText(/^\d+:\d\d$/);
    await expect(time).not.toHaveText('0:00', { timeout: 30_000 });
    await openTrafficWindow(page);
    await page.getByRole('slider', { name: 'Traffic intensity' }).press('Home');
    const changedAt = await time.innerText();
    await expect(time).not.toHaveText(changedAt, { timeout: 30_000 });
    await expect(time).not.toHaveText('0:00');
    await expect(goals.getByRole('status')).toHaveText(
        'Improve the network at your own pace.',
    );
    await restartScenario(page);
    await expect(time).toHaveText('0:00');
    await returnToSandbox(page);
    await expect(goals).toHaveCount(0);
    expect(browserErrors).toEqual([]);
});

test('reaches the goals of an imported scenario and continues', async ({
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
    await expect(goals.getByRole('status')).toContainText('Goals reached.', {
        timeout: 200_000,
    });
    const time = goals.getByText(/^\d+:\d\d$/);
    const reachedAt = await time.innerText();
    await expect(time).not.toHaveText(reachedAt, { timeout: 30_000 });
    await expect(
        page.getByRole('button', { name: 'Pause simulation' }),
    ).toBeEnabled();
    await page.screenshot({ path: testInfo.outputPath('reached.png') });
    expect(browserErrors).toEqual([]);
});
