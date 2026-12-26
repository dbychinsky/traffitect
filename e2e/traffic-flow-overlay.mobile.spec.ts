import { expect, test } from '@playwright/test';
import {
    collectBrowserErrors,
    loadNorthVillage,
    openCleanEditor,
} from './support/editor';

test('shows the traffic flow overlay and its legend on a small screen', async ({
    page,
}, testInfo) => {
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    await loadNorthVillage(page);
    const overlay = page.getByRole('button', { name: 'Traffic flow overlay' });
    const legend = page.getByRole('figure', { name: 'Traffic flow legend' });
    await expect(overlay).toHaveAttribute('aria-pressed', 'false');
    await overlay.tap();
    await expect(legend).toBeInViewport({ ratio: 1 });

    const legendBounds = await legend.boundingBox();
    if (legendBounds === null) throw new Error('Expected legend bounds.');
    for (const control of [
        page.getByRole('banner', { name: 'Map status' }),
        page.getByRole('group', { name: 'History controls' }),
        page.getByRole('button', { name: 'Open traffic demand' }),
        page.getByRole('navigation', { name: 'Editor tool categories' }),
    ]) {
        const bounds = await control.boundingBox();
        if (bounds === null) throw new Error('Expected control bounds.');
        expect(
            legendBounds.x + legendBounds.width <= bounds.x ||
                bounds.x + bounds.width <= legendBounds.x ||
                legendBounds.y + legendBounds.height <= bounds.y ||
                bounds.y + bounds.height <= legendBounds.y,
        ).toBe(true);
    }
    await page.screenshot({ path: testInfo.outputPath('overlay-mobile.png') });

    // The narrowest supported width keeps every status bar command reachable.
    const viewport = page.viewportSize();
    if (viewport === null) throw new Error('Expected a viewport.');
    if (viewport.width < viewport.height) {
        await page.setViewportSize({ width: 320, height: 568 });
        await expect(
            page.getByRole('button', { name: 'Start simulation' }),
        ).toBeInViewport({ ratio: 1 });
        await expect(legend).toBeInViewport({ ratio: 1 });
        await page.setViewportSize(viewport);
    }

    // A window uses the same space, so the legend gives way to it.
    await page.getByRole('button', { name: 'Open traffic statistics' }).tap();
    await expect(legend).toHaveCount(0);
    await page.getByRole('button', { name: 'Close traffic statistics' }).tap();
    await expect(legend).toBeVisible();
    await overlay.tap();
    await expect(legend).toHaveCount(0);
    expect(browserErrors).toEqual([]);
});
