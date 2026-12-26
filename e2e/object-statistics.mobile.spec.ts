import { expect, test } from '@playwright/test';
import {
    collectBrowserErrors,
    inspectRoadNetwork,
    loadNorthVillage,
    openCleanEditor,
    worldToCanvasPoint,
} from './support/editor';

test('inspects a tapped road without hiding the map', async ({
    page,
}, testInfo) => {
    test.setTimeout(90_000);
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    await loadNorthVillage(page);
    await page.getByRole('button', { name: 'Start simulation' }).tap();
    await page.getByRole('button', { name: 'Traffic flow overlay' }).tap();

    const { segments } = await inspectRoadNetwork(page);
    const intersection = page.getByRole('region', {
        name: 'Intersection statistics',
    });
    const point = await worldToCanvasPoint(page, { x: 0, z: 0 });
    await page.touchscreen.tap(point.x, point.y);
    await expect(intersection).toBeVisible();
    await expect(
        page.getByRole('group', { name: 'History controls' }),
    ).toHaveCount(0);
    await expect(
        intersection.getByRole('status', { name: 'Flow efficiency' }),
    ).toHaveText(/^\d+%$/, { timeout: 40_000 });

    const viewport = page.viewportSize();
    const bounds = await intersection.boundingBox();
    const dock = await page
        .getByRole('navigation', { name: 'Editor tool categories' })
        .boundingBox();
    if (viewport === null || bounds === null || dock === null) {
        throw new Error('Expected mobile interface bounds.');
    }
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(dock.y);
    if (viewport.width < viewport.height) {
        expect(bounds.y + bounds.height).toBeLessThan(viewport.height * 0.62);
    }
    await page.screenshot({ path: testInfo.outputPath('intersection.png') });

    await page
        .getByRole('button', { name: 'Close Intersection statistics' })
        .tap();
    await expect(intersection).toHaveCount(0);
    await expect(
        page.getByRole('group', { name: 'History controls' }),
    ).toBeVisible();
    expect((await inspectRoadNetwork(page)).segments).toHaveLength(
        segments.length,
    );
    expect(browserErrors).toEqual([]);
});
