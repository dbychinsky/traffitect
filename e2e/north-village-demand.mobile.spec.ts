import { expect, test } from '@playwright/test';
import { openCleanEditor } from './support/editor';

test('keeps North Village demand controls usable on mobile', async ({
    page,
}, testInfo) => {
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Load North Village' }).click();
    const demandWindow = page.getByRole('button', {
        name: 'Restore Traffic demand',
    });
    await expect(demandWindow).toBeVisible();
    await demandWindow.click();
    const residentialSlider = page.getByRole('slider', {
        name: 'Residential area to Employment area weight',
    });
    await expect(residentialSlider).toBeVisible();

    const panelBounds = await page
        .getByRole('region', { exact: true, name: 'Traffic demand' })
        .boundingBox();
    const viewport = page.viewportSize();
    expect(panelBounds).not.toBeNull();
    expect(viewport).not.toBeNull();
    if (panelBounds === null || viewport === null) {
        throw new Error('Expected mobile demand panel bounds.');
    }
    expect(panelBounds.x).toBeGreaterThanOrEqual(0);
    expect(panelBounds.y).toBeGreaterThanOrEqual(0);
    expect(panelBounds.x + panelBounds.width).toBeLessThanOrEqual(
        viewport.width,
    );
    expect(panelBounds.y + panelBounds.height).toBeLessThanOrEqual(
        viewport.height,
    );

    await residentialSlider.press('End');
    await expect(residentialSlider).toHaveValue('100');
    await page.screenshot({
        path: testInfo.outputPath('north-village-demand-mobile.png'),
    });
    await page.getByRole('button', { name: 'Reset defaults' }).click();
    await expect(residentialSlider).toHaveValue('50');
    await page
        .getByRole('checkbox', { name: 'Show traffic locations' })
        .uncheck();
    await expect(residentialSlider).toHaveValue('50');
    await page.getByRole('button', { name: 'Return to Sandbox' }).click();
    await expect(
        page.getByRole('button', { name: 'Restore Traffic demand' }),
    ).toHaveCount(0);
});
