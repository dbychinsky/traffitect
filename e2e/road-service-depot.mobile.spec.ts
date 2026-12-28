import { expect, test, type Page } from '@playwright/test';
import {
    collectBrowserErrors,
    inspectDepots,
    inspectRoadEditor,
    openCleanEditor,
} from './support/editor';

test.use({ actionTimeout: 10_000 });

const ROAD_LENGTH: number = 14;

test('places, removes, and restores a depot with touch controls', async ({
    page,
}, testInfo) => {
    test.setTimeout(90_000);
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    await expect(
        page.getByRole('button', { name: 'Service', exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await buildRoad(page);

    await tap(page, 'Return to tool selection');
    await tap(page, 'Service');
    await tap(page, 'Road service depot');
    const place = page.getByRole('button', { name: 'Place depot' });
    // The crosshair is still at the end of the road.
    await expect(place).toBeDisabled();
    await expect(page.getByTestId('road-edit-notice')).toBeVisible();
    await panUntil(page, 'Pan map left', () => place.isEnabled());
    await tap(page, 'Rotate depot right');
    await tap(page, 'Face the road');
    await expect(place).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('preview.png') });
    await place.tap();
    await expect.poll(() => inspectDepots(page)).toHaveLength(1);
    const placed = await inspectDepots(page);
    expect(placed[0].driveways).toHaveLength(2);

    await tap(page, 'Return to tool selection');
    await tap(page, 'Remove');
    await tap(page, 'Remove depot');
    const remove = page.getByRole('button', { name: 'Remove depot' });
    await panUntil(page, 'Pan map up', () => remove.isEnabled());
    await page.screenshot({ path: testInfo.outputPath('removal.png') });
    await remove.tap();
    await expect.poll(() => inspectDepots(page)).toEqual([]);
    await tap(page, 'Undo last road action');
    await expect.poll(() => inspectDepots(page)).toEqual(placed);
    expect(browserErrors).toEqual([]);
});

async function buildRoad(page: Page): Promise<void> {
    await tap(page, 'Roads');
    await tap(page, 'Two-lane road');
    await tap(page, 'Set start');
    await tap(page, 'Toggle camera controls');
    await panUntil(page, 'Pan map right', async () => {
        const { draft } = await inspectRoadEditor(page);
        const start = draft?.points[0];
        const end = draft?.previewPoint;

        return (
            start !== undefined &&
            end !== undefined &&
            end !== null &&
            draft?.isPreviewValid === true &&
            Math.hypot(end.x - start.x, end.z - start.z) > ROAD_LENGTH
        );
    });
    await tap(page, 'Build road');
    await expect
        .poll(async () => (await inspectRoadEditor(page)).segments.length)
        .toBe(1);
}

async function panUntil(
    page: Page,
    control: string,
    isDone: () => Promise<boolean>,
): Promise<void> {
    for (let step = 0; step < 20; step += 1) {
        // The camera moves smoothly after each command.
        await page.waitForTimeout(450);
        if (await isDone()) return;
        await tap(page, control);
    }
    throw new Error(`${control} did not reach the target.`);
}

async function tap(page: Page, name: string): Promise<void> {
    await page.getByRole('button', { name, exact: true }).tap();
}
