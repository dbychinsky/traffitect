import { expect, test, type Locator, type Page } from '@playwright/test';
import {
    collectBrowserErrors,
    loadNorthVillage,
    openCleanEditor,
} from './support/editor';

test('shows readable statistics on a small screen', async ({
    page,
}, testInfo) => {
    test.setTimeout(90_000);
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    await loadNorthVillage(page);
    await page.getByRole('button', { name: 'Start simulation' }).tap();
    await page.getByRole('button', { name: 'Open traffic statistics' }).tap();

    const panel = page.getByRole('region', {
        name: 'Traffic statistics',
        exact: true,
    });
    const chart = page.getByRole('group', { name: /Flow efficiency history/ });
    await expect(page.getByTestId('efficiency-line')).toHaveCount(1, {
        timeout: 45_000,
    });
    await expectInsideFreeArea(page, panel);
    await chart.scrollIntoViewIfNeeded();
    await expectInsideFreeArea(page, chart);
    for (const label of await page.getByRole('term').all()) {
        await label.scrollIntoViewIfNeeded();
        await expect(label).toBeInViewport({ ratio: 1 });
    }
    await page.screenshot({
        path: testInfo.outputPath('traffic-statistics-mobile.png'),
    });

    await page
        .getByRole('button', { name: 'Collapse Traffic statistics' })
        .tap();
    await expect(chart).toHaveCount(0);
    await page.getByRole('button', { name: 'Close traffic statistics' }).tap();
    await expect(panel).toHaveCount(0);
    await expect(
        page.getByRole('group', { name: 'History controls' }),
    ).toBeVisible();
    expect(browserErrors).toEqual([]);
});

async function expectInsideFreeArea(
    page: Page,
    element: Locator,
): Promise<void> {
    const bounds = await element.boundingBox();
    const statusBar = await page
        .getByRole('banner', { name: 'Map status' })
        .boundingBox();
    const dock = await page
        .getByRole('navigation', { name: 'Editor tool categories' })
        .boundingBox();
    const viewport = page.viewportSize();
    if (
        bounds === null ||
        statusBar === null ||
        dock === null ||
        viewport === null
    ) {
        throw new Error('Expected mobile interface bounds.');
    }

    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
    expect(bounds.y).toBeGreaterThanOrEqual(statusBar.y + statusBar.height);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(dock.y);
}
