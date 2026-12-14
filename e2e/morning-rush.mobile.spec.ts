import { expect, test } from '@playwright/test';
import { openCleanEditor, readExportedNetwork } from './support/editor';

test('opens and exits Morning Rush on mobile', async ({ page }, testInfo) => {
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Load Morning Rush' }).click();
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(9);
    await page.screenshot({
        path: testInfo.outputPath('morning-rush-mobile.png'),
    });
    await page.getByRole('button', { name: 'Return to Sandbox' }).click();
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(0);
});
