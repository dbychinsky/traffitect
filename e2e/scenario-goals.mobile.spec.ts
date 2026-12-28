import { expect, test } from '@playwright/test';
import {
    collectBrowserErrors,
    loadNorthVillage,
    openCleanEditor,
} from './support/editor';

test('opens the goals of a scenario on a small screen', async ({
    page,
}, testInfo) => {
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    const open = page.getByRole('button', { name: 'Open goals' });
    await expect(open).toHaveCount(0);
    await loadNorthVillage(page);
    await expect(open).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('map.png') });
    await open.tap();
    const goals = page.getByRole('region', { name: 'Goals', exact: true });
    await expect(goals).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('goals.png') });
    await goals.getByRole('button', { name: 'Close Goals' }).tap();
    await expect(goals).toHaveCount(0);
    expect(browserErrors).toEqual([]);
});
