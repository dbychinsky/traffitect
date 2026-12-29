import { expect, test } from '@playwright/test';
import {
    openCleanEditor,
    openGameModeMenu,
    readExportedNetwork,
    loadNorthVillage,
    returnToSandbox,
} from './support/editor';

const LOCATION_LABELS: readonly string[] = [
    'Residential area',
    'Employment area',
    'Western external connection',
    'Eastern external connection',
];

test('opens and exits North Village on mobile', async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    await loadNorthVillage(page);
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(16);
    await openGameModeMenu(page);
    await expect(
        page.getByRole('checkbox', { name: 'Show traffic locations' }),
    ).toBeChecked();
    await page.getByRole('button', { name: /^Game mode: / }).click();
    for (const locationLabel of LOCATION_LABELS) {
        const label = page.getByText(locationLabel, { exact: true });
        await expect(label).toBeVisible();
        const bounds = await label.boundingBox();
        const viewport = page.viewportSize();

        expect(bounds).not.toBeNull();
        expect(viewport).not.toBeNull();
        if (bounds === null || viewport === null) {
            throw new Error('Expected mobile location label bounds.');
        }
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
        const accessMarkers = page.locator(
            `[aria-label="${locationLabel} road access"]`,
        );
        const accessMarkerCount = await accessMarkers.count();
        for (let index = 0; index < accessMarkerCount; index += 1) {
            const markerBounds = await accessMarkers.nth(index).boundingBox();
            expect(markerBounds).not.toBeNull();
            if (markerBounds === null) {
                throw new Error('Expected mobile access marker bounds.');
            }
            expect(
                bounds.x + bounds.width <= markerBounds.x ||
                    markerBounds.x + markerBounds.width <= bounds.x ||
                    bounds.y + bounds.height <= markerBounds.y ||
                    markerBounds.y + markerBounds.height <= bounds.y,
            ).toBe(true);
        }

        const statusBarBounds = await page
            .getByRole('banner', { name: 'Map status' })
            .boundingBox();
        expect(statusBarBounds).not.toBeNull();
        if (statusBarBounds === null) {
            throw new Error('Expected mobile status bar bounds.');
        }
        expect(bounds.y).toBeGreaterThanOrEqual(
            statusBarBounds.y + statusBarBounds.height,
        );
    }
    await expect(page.locator('[aria-label$="road access"]')).toHaveCount(6);
    await page.screenshot({
        path: testInfo.outputPath('north-village-mobile.png'),
    });
    await returnToSandbox(page);
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(0);
});
