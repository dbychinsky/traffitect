import { expect, test, type Page } from '@playwright/test';
import {
    collectBrowserErrors,
    constructRoad,
    countRoadTints,
    inspectRoadNetwork,
    loadNorthVillage,
    openCleanEditor,
    openTrafficWindow,
    selectManualRouteEndpoint,
    selectRoadTool,
    startAndObserveAutomaticTraffic,
} from './support/editor';

const OVERLAY_NAME: string = 'Traffic flow overlay';

test('tints opposite directions of an asymmetric road independently', async ({
    page,
}, testInfo) => {
    test.setTimeout(120_000);
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    const overlay = page.getByRole('button', { name: OVERLAY_NAME });
    await expect(overlay).toHaveAttribute('aria-pressed', 'false');
    await expect(
        page.getByRole('figure', { name: 'Traffic flow legend' }),
    ).toHaveCount(0);
    await overlay.click();
    await expect(
        page.getByRole('figure', { name: 'Traffic flow legend' }),
    ).toBeVisible();

    // The overlay stays on during construction and must not catch the pointer.
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: -14, z: 0 },
        { x: 6, z: 0 },
        'asymmetric-1-forward-2-backward',
        1,
    );
    await constructRoad(
        page,
        testInfo,
        { x: 6, z: 0 },
        { x: 14, z: 0 },
        'asymmetric-1-forward-2-backward',
        2,
    );
    await page.getByRole('button', { name: 'Close Roads catalogue' }).click();

    const { lanes, segments } = await inspectRoadNetwork(page);
    const sourceId = segments[0].id;
    const readLane = (segmentId: string, direction: string) => {
        const lane = lanes.find(
            (candidate) =>
                candidate.segmentId === segmentId &&
                candidate.direction === direction,
        );
        if (lane === undefined) throw new Error('Expected a road lane.');
        return lane.centerline;
    };
    const forward = readLane(sourceId, 'forward');
    const destination = readLane(segments[1].id, 'forward');
    // The queue may stop on either segment, so both are sampled.
    const forwardPoints = [
        ...createSamplePoints(forward),
        ...createSamplePoints(destination),
    ];
    const backwardPoints = [
        ...createSamplePoints(readLane(sourceId, 'backward')),
        ...createSamplePoints(readLane(segments[1].id, 'backward')),
    ];
    expect((await countRoadTints(page, forwardPoints)).grey).toBeGreaterThan(6);
    expect((await countRoadTints(page, backwardPoints)).grey).toBeGreaterThan(
        6,
    );

    await openTrafficWindow(page);
    await page.getByRole('button', { name: 'Manual routes' }).click();
    await selectManualRouteEndpoint(page, 'start', forward[0]);
    await selectManualRouteEndpoint(
        page,
        'destination',
        destination[destination.length - 1],
    );
    await page.getByRole('button', { name: 'Start Route A' }).click();
    await expect
        .poll(async () => (await countRoadTints(page, forwardPoints)).green, {
            timeout: 30_000,
        })
        .toBeGreaterThan(3);
    expect((await countRoadTints(page, backwardPoints)).grey).toBeGreaterThan(
        6,
    );

    await page.getByRole('button', { name: 'Stop leader' }).click();
    await expect
        .poll(async () => (await countRoadTints(page, forwardPoints)).red, {
            timeout: 60_000,
        })
        .toBeGreaterThan(3);
    expect((await countRoadTints(page, backwardPoints)).grey).toBeGreaterThan(
        6,
    );
    await page.screenshot({ path: testInfo.outputPath('directions.png') });

    await overlay.click();
    await expect
        .poll(async () => (await countRoadTints(page, backwardPoints)).grey)
        .toBeLessThan(3);
    expect(browserErrors).toEqual([]);
});

test('keeps North Village readable and editable with the overlay', async ({
    page,
}, testInfo) => {
    test.setTimeout(90_000);
    const browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
    page.on('dialog', (dialog) => void dialog.accept());
    await loadNorthVillage(page);
    await page.getByRole('button', { name: OVERLAY_NAME }).click();
    await startAndObserveAutomaticTraffic(page, testInfo);
    await expect(page.getByRole('listitem')).toHaveCount(6);

    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -4, z: 15 },
        { x: 4, z: 15 },
        'two-lane',
        17,
    );
    await expectNewRoadIsGrey(page);
    await page.screenshot({ path: testInfo.outputPath('north-village.png') });
    expect(browserErrors).toEqual([]);
});

async function expectNewRoadIsGrey(page: Page): Promise<void> {
    const { lanes, segments } = await inspectRoadNetwork(page);
    const lane = lanes.find(
        (candidate) => candidate.segmentId === segments.at(-1)?.id,
    );
    if (lane === undefined) throw new Error('Expected the new road.');

    await expect
        .poll(
            async () =>
                (
                    await countRoadTints(
                        page,
                        createSamplePoints(lane.centerline),
                    )
                ).grey,
        )
        .toBeGreaterThan(3);
}

/**
 * Spreads points along a straight lane, away from its ends.
 */
function createSamplePoints(
    centerline: readonly E2ERoadPoint[],
): readonly E2ERoadPoint[] {
    const start = centerline[0];
    const end = centerline[centerline.length - 1];

    return Array.from({ length: 9 }, (_, index) => {
        const progress: number = 0.1 + index * 0.1;
        return {
            x: start.x + (end.x - start.x) * progress,
            z: start.z + (end.z - start.z) * progress,
        };
    });
}
