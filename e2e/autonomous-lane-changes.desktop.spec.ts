import { expect, test } from '@playwright/test';
import {
    collectBrowserErrors,
    inspectTrafficSession,
    openCleanEditor,
    startAndObserveAutomaticTraffic,
} from './support/editor';

const AUTONOMOUS_LANE_CHANGE_LABEL = 'Autonomous lane changes (experimental)';

test('toggles autonomous lane changes in Sandbox and Morning Rush', async ({
    page,
}, testInfo) => {
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);

    const autonomousLaneChanges = page.getByRole('checkbox', {
        name: AUTONOMOUS_LANE_CHANGE_LABEL,
    });
    await expect(autonomousLaneChanges).not.toBeChecked();
    await autonomousLaneChanges.check();
    await expect(autonomousLaneChanges).toBeChecked();
    await autonomousLaneChanges.uncheck();
    await expect(autonomousLaneChanges).not.toBeChecked();

    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Load Morning Rush' }).click();
    await expect(autonomousLaneChanges).not.toBeChecked();
    await autonomousLaneChanges.check();
    await expect(autonomousLaneChanges).toBeChecked();

    const startedSession = await startAndObserveAutomaticTraffic(
        page,
        testInfo,
    );
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
    const pausedSession = await inspectTrafficSession(page);
    expect(pausedSession.activeVehicles.length).toBeGreaterThan(0);
    expect(startedSession.activeVehicles.length).toBeGreaterThan(0);

    await autonomousLaneChanges.uncheck();
    await expect(autonomousLaneChanges).not.toBeChecked();
    expect((await inspectTrafficSession(page)).activeVehicles).toEqual(
        pausedSession.activeVehicles,
    );
    expect(browserErrors).toEqual([]);
});
