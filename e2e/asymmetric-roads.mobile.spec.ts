import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
    collectBrowserErrors,
    inspectRoadEditor,
    inspectRoadNetwork,
    inspectTrafficSession,
    openCleanEditor,
    readExportedNetwork,
    type BrowserError,
} from './support/editor';

const PROFILE_LANES: Readonly<
    Record<string, { readonly forward: number; readonly backward: number }>
> = {
    'asymmetric-1-forward-2-backward': { forward: 1, backward: 2 },
    'asymmetric-2-forward-1-backward': { forward: 2, backward: 1 },
    'asymmetric-2-forward-3-backward': { forward: 2, backward: 3 },
    'asymmetric-3-forward-2-backward': { forward: 3, backward: 2 },
};

const MOBILE_PROJECTS = [
    'chromium-mobile-landscape',
    'chromium-mobile-portrait',
] as const;

const MOBILE_PROFILE_CASES = [
    {
        profile: 'asymmetric-1-forward-2-backward',
        tool: 'Three-lane road 1+2',
    },
    {
        profile: 'asymmetric-2-forward-1-backward',
        tool: 'Three-lane road 1+2',
    },
    {
        profile: 'asymmetric-2-forward-3-backward',
        tool: 'Five-lane road 2+3',
    },
    {
        profile: 'asymmetric-3-forward-2-backward',
        tool: 'Five-lane road 2+3',
    },
] as const;

let browserErrors: BrowserError[] = [];

test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
});

test.afterEach(() => {
    expect(browserErrors).toEqual([]);
});

for (const profileCase of MOBILE_PROFILE_CASES) {
    test(`A15/A16 constructs ${profileCase.profile} with mobile touch`, async ({
        page,
    }, testInfo) => {
        const orientation = getMobileOrientation(testInfo);
        await expectMobileViewport(page, orientation);
        await touchButton(page, 'Roads');
        await expect(
            page.getByRole('button', { name: 'Three-lane road 1+2' }),
        ).toBeVisible();
        await expect(
            page.getByRole('button', { name: 'Five-lane road 2+3' }),
        ).toBeVisible();
        await assertButtonFitsViewport(page, profileCase.tool);

        await selectRoadToolByTouch(page, profileCase.tool);
        await touchButton(page, 'Expand tool settings');
        await expect(
            page.getByRole('region', { name: 'Road settings' }),
        ).toBeVisible();
        await touchButton(page, 'Toggle camera controls');

        const profile = profileCase.profile;
        const laneCounts = PROFILE_LANES[profile];
        const selectedProfile = (await inspectRoadEditor(page))
            .selectedRoadProfile;
        if (selectedProfile !== profile) {
            await touchButton(page, 'Reverse asymmetry');
        }
        await expect(
            page.getByText(
                `Forward ${laneCounts?.forward} · Backward ${laneCounts?.backward}`,
            ),
        ).toBeVisible();

        const network = await buildStraightRoadByTouch(
            page,
            testInfo,
            profile,
            true,
        );
        expect(network.segments).toHaveLength(1);
        expect(network.segments[0]?.profile).toBe(profile);
        expect(network.trajectoryIssues).toEqual([]);
        assertProfileLaneOrientations(network);

        await touchButton(page, 'Undo last road action');
        await expect
            .poll(async () => (await readExportedNetwork(page)).segments.length)
            .toBe(0);
        await touchButton(page, 'Redo last road action');
        await expect
            .poll(async () => (await readExportedNetwork(page)).segments.length)
            .toBe(1);
        await testInfo.attach(`${orientation}-${profile}-network`, {
            body: JSON.stringify(network, null, 2),
            contentType: 'application/json',
        });
    });
}

test('A15/A16 preserves and cancels curved touch construction drafts', async ({
    page,
}, testInfo) => {
    const orientation = getMobileOrientation(testInfo);
    const initialViewport = await page.evaluate(() => ({
        height: window.innerHeight,
        width: window.innerWidth,
    }));

    await selectRoadToolByTouch(page, 'Three-lane road 1+2');
    await touchButton(page, 'Expand tool settings');
    await touchButton(page, 'Curved construction');
    await expect(
        page.getByRole('button', { name: 'Curved construction' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await touchButton(page, 'Toggle camera controls');

    await beginTouchDraft(page);
    const firstDraft = await requireRoadDraft(page);
    expect(firstDraft.points).toHaveLength(1);
    const firstPoint = firstDraft.points[0];
    expect(firstPoint).toBeDefined();

    const changedViewport =
        orientation === 'portrait'
            ? { width: 915, height: 412 }
            : { width: 412, height: 915 };
    await page.setViewportSize(changedViewport);
    await expect
        .poll(() =>
            page.evaluate(
                (expectedOrientation) =>
                    window.matchMedia(`(orientation: ${expectedOrientation})`)
                        .matches,
                orientation === 'portrait' ? 'landscape' : 'portrait',
            ),
        )
        .toBe(true);
    await expect
        .poll(async () => (await inspectRoadEditor(page)).draft?.points.length)
        .toBe(1);
    expect((await requireRoadDraft(page)).points[0]).toEqual(firstPoint);
    await page.setViewportSize(initialViewport);
    await expect
        .poll(() =>
            page.evaluate(
                (expectedOrientation) =>
                    window.matchMedia(`(orientation: ${expectedOrientation})`)
                        .matches,
                orientation,
            ),
        )
        .toBe(true);
    await expect
        .poll(async () => (await inspectRoadEditor(page)).draft?.points.length)
        .toBe(1);

    await moveDraftPreview(page, 'Pan map up');
    await expect(
        page.getByRole('button', { name: 'Set direction' }),
    ).toBeEnabled();
    await assertButtonFitsViewport(page, 'Set direction');
    await touchButton(page, 'Set direction');
    const directedDraft = await requireRoadDraft(page);
    expect(directedDraft.points).toHaveLength(2);
    await touchButton(page, 'Cancel construction');
    expect((await inspectRoadEditor(page)).draft).toBeNull();
    expect((await inspectRoadNetwork(page)).segments).toHaveLength(0);

    await beginTouchDraft(page);
    await moveDraftPreview(page, 'Pan map up');
    await touchButton(page, 'Set direction');
    await moveDraftPreview(page, 'Pan map right');
    await moveDraftPreview(page, 'Pan map down');
    const curvedDraft = await requireRoadDraft(page);
    expect(curvedDraft.points).toHaveLength(2);
    expect(curvedDraft.previewPoint).not.toBeNull();
    expect(curvedDraft.isPreviewValid).toBe(true);
    assertCurvedPoints(
        curvedDraft.points[0],
        curvedDraft.points[1],
        curvedDraft.previewPoint,
    );
    await attachCanvasScreenshot(
        page,
        testInfo,
        `${orientation}-curved-preview`,
    );

    await touchButton(page, 'Build road');
    await expect
        .poll(async () => (await inspectRoadNetwork(page)).segments.length)
        .toBe(1);
    const network = await inspectRoadNetwork(page);
    expect(network.segments[0]?.profile).toBe(
        'asymmetric-1-forward-2-backward',
    );
    expect(network.segments[0]?.controlPoint).toEqual(curvedDraft.points[1]);
    expect(network.trajectoryIssues).toEqual([]);
    await attachCanvasScreenshot(
        page,
        testInfo,
        `${orientation}-curved-committed`,
    );
});

test('A19 places an asymmetric-road crosswalk through mobile editing controls', async ({
    page,
}, testInfo) => {
    const orientation = getMobileOrientation(testInfo);
    await touchButton(page, 'Roads');
    await selectRoadToolByTouch(page, 'Three-lane road 1+2');
    await touchButton(page, 'Expand tool settings');
    await touchButton(page, 'Toggle camera controls');
    const network = await buildStraightRoadByTouch(
        page,
        testInfo,
        'asymmetric-1-forward-2-backward',
        false,
    );
    const segment = network.segments[0];
    if (segment === undefined) {
        throw new Error('Expected the mobile asymmetric road.');
    }

    await touchButton(page, 'Return to tool selection');
    await touchButton(page, 'Markings');
    await touchButton(page, 'Crosswalk');
    const panDirections = [
        'Pan map left',
        'Pan map right',
        'Pan map up',
        'Pan map down',
    ] as const;
    const placeCrossingButton = page.getByRole('button', {
        name: 'Place crossing',
    });
    for (let attempt = 0; attempt < 8; attempt += 1) {
        if (await placeCrossingButton.isEnabled()) {
            break;
        }
        await touchButton(page, panDirections[attempt % panDirections.length]);
    }
    await expect(placeCrossingButton).toBeEnabled();
    await touchButton(page, 'Place crossing');

    await expect
        .poll(async () => {
            const exportedNetwork = await readExportedNetwork(page);
            return (
                exportedNetwork.markingConfiguration?.segmentCrosswalks ?? []
            );
        })
        .toHaveLength(1);
    await page.getByRole('button', { name: 'Undo last road action' }).tap();
    await expect
        .poll(async () => {
            const exportedNetwork = await readExportedNetwork(page);
            return (
                exportedNetwork.markingConfiguration?.segmentCrosswalks ?? []
            );
        })
        .toHaveLength(0);
    await page.getByRole('button', { name: 'Redo last road action' }).tap();
    await expect
        .poll(async () => {
            const exportedNetwork = await readExportedNetwork(page);
            return (
                exportedNetwork.markingConfiguration?.segmentCrosswalks ?? []
            );
        })
        .toHaveLength(1);
    await attachCanvasScreenshot(
        page,
        testInfo,
        `${orientation}-asymmetric-crosswalk`,
    );
});

test('A15/A16 continues asymmetric roads into a mixed-profile T-junction', async ({
    page,
}, testInfo) => {
    const orientation = getMobileOrientation(testInfo);
    await selectRoadToolByTouch(page, 'Three-lane road 1+2');
    await touchButton(page, 'Toggle camera controls');

    await buildStraightRoadByTouch(
        page,
        testInfo,
        'asymmetric-1-forward-2-backward',
        false,
    );
    const firstNetwork = await inspectRoadNetwork(page);
    const firstSegment = firstNetwork.segments[0];
    expect(firstSegment).toBeDefined();

    await buildStraightRoadByTouch(
        page,
        testInfo,
        'asymmetric-1-forward-2-backward',
        false,
    );
    const continuedNetwork = await inspectRoadNetwork(page);
    const continuation = continuedNetwork.segments[1];
    expect(continuation?.startNodeId).toBe(firstSegment?.endNodeId);

    const junctionNode = continuedNetwork.nodes.find(
        (node) => node.id === firstSegment?.endNodeId,
    );
    expect(junctionNode).toBeDefined();

    await selectRoadToolByTouch(page, 'Two-lane road');
    if (junctionNode !== undefined) {
        await centerRoadPointOnCrosshair(page, junctionNode.point);
    }
    await buildStraightRoadByTouch(
        page,
        testInfo,
        'two-lane',
        false,
        'Pan map up',
    );
    const tJunctionNetwork = await inspectRoadNetwork(page);
    await testInfo.attach(`${orientation}-t-junction-network`, {
        body: JSON.stringify(tJunctionNetwork, null, 2),
        contentType: 'application/json',
    });
    const incidentSegments = tJunctionNetwork.segments.filter(
        (segment) =>
            segment.startNodeId === junctionNode?.id ||
            segment.endNodeId === junctionNode?.id,
    );
    expect(incidentSegments).toHaveLength(3);
    expect(
        tJunctionNetwork.connections.some(
            (connection) => connection.nodeId === junctionNode?.id,
        ),
    ).toBe(true);
    expect(tJunctionNetwork.trajectoryIssues).toEqual([]);
    assertProfileLaneOrientations(tJunctionNetwork);

    await touchButton(page, 'Undo last road action');
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(2);
    await touchButton(page, 'Redo last road action');
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(3);
});

test('A15/A16 rejects unsupported profile transitions with visible feedback', async ({
    page,
}, testInfo) => {
    await selectRoadToolByTouch(page, 'Three-lane road 1+2');
    await touchButton(page, 'Toggle camera controls');
    await buildStraightRoadByTouch(
        page,
        testInfo,
        'asymmetric-1-forward-2-backward',
        false,
    );
    await selectRoadToolByTouch(page, 'Two-lane road');

    await beginTouchDraft(page);
    await moveDraftPreview(page, 'Pan map up');
    const draft = await requireRoadDraft(page);
    expect(draft.isPreviewValid).toBe(false);
    await expect(page.getByTestId('road-edit-notice')).toHaveText(
        'Unsupported geometry: unequal road profiles cannot be joined here, or the curve is too tight.',
    );
    await expect(
        page.getByRole('button', { name: 'Build road' }),
    ).toBeDisabled();
    await assertButtonFitsViewport(page, 'Cancel construction');
    await touchButton(page, 'Cancel construction');
    expect((await inspectRoadEditor(page)).draft).toBeNull();
    expect((await readExportedNetwork(page)).segments).toHaveLength(1);
});

test('A15/A16 moves traffic and keeps mobile camera gestures available', async ({
    page,
}, testInfo) => {
    const orientation = getMobileOrientation(testInfo);
    await expectMobileViewport(page, orientation);
    await selectRoadToolByTouch(page, 'Three-lane road 1+2');
    await touchButton(page, 'Toggle camera controls');
    await buildStraightRoadByTouch(
        page,
        testInfo,
        'asymmetric-1-forward-2-backward',
        true,
    );
    const network = await inspectRoadNetwork(page);
    expect(network.segments).toHaveLength(1);
    assertProfileLaneOrientations(network);
    expect(network.trajectoryIssues).toEqual([]);

    const originBeforeGesture = await projectOrigin(page);
    const canvasBounds = await page.locator('canvas').boundingBox();
    expect(canvasBounds).not.toBeNull();
    if (canvasBounds === null) {
        throw new Error('The mobile editor Canvas has no visible bounds.');
    }
    await dispatchTouchSwipe(
        page,
        {
            x: canvasBounds.x + canvasBounds.width / 2 - 36,
            y: canvasBounds.y + canvasBounds.height / 2,
        },
        {
            x: canvasBounds.x + canvasBounds.width / 2 + 36,
            y: canvasBounds.y + canvasBounds.height / 2,
        },
    );
    await expect
        .poll(async () => {
            const originAfterGesture = await projectOrigin(page);

            return originAfterGesture === null || originBeforeGesture === null
                ? 0
                : Math.hypot(
                      originAfterGesture.x - originBeforeGesture.x,
                      originAfterGesture.y - originBeforeGesture.y,
                  );
        })
        .toBeGreaterThan(8);

    await touchButton(page, 'Open traffic controls');
    await page.getByRole('slider', { name: 'Traffic intensity' }).press('End');
    await expect(page.getByText('High', { exact: true })).toBeVisible();
    await assertButtonFitsViewport(page, 'Start traffic');
    await touchButton(page, 'Start traffic');
    await expect(page.getByText('Automatic traffic generating')).toBeVisible();
    await expect
        .poll(
            async () =>
                (await inspectTrafficSession(page)).spawnedVehicleIds.length,
            { timeout: 30_000, intervals: [100, 250, 500] },
        )
        .toBeGreaterThan(0);
    const spawnedSnapshot = await inspectTrafficSession(page);
    const firstVehicleId = spawnedSnapshot.spawnedVehicleIds[0];
    expect(firstVehicleId).toBeDefined();
    await expect
        .poll(
            async () => {
                const snapshot = await inspectTrafficSession(page);
                const vehicle = snapshot.activeVehicles.find(
                    (candidate) => candidate.id === firstVehicleId,
                );

                return (
                    vehicle !== undefined || snapshot.completedRouteCount > 0
                );
            },
            { timeout: 15_000 },
        )
        .toBe(true);
    const movingSnapshot = await inspectTrafficSession(page);
    expect(
        movingSnapshot.activeVehicles.length +
            movingSnapshot.completedRouteCount,
    ).toBeGreaterThan(0);
    await testInfo.attach(`${orientation}-mobile-traffic-snapshot`, {
        body: JSON.stringify(movingSnapshot, null, 2),
        contentType: 'application/json',
    });
    await attachCanvasScreenshot(
        page,
        testInfo,
        `${orientation}-mobile-traffic`,
    );
});

async function buildStraightRoadByTouch(
    page: Page,
    testInfo: TestInfo,
    expectedProfile: string,
    attachScreenshots: boolean,
    cameraControlName: string = 'Pan map right',
): Promise<E2ERoadNetworkSnapshot> {
    const previousSegmentCount = (await inspectRoadNetwork(page)).segments
        .length;
    await beginTouchDraft(page);
    await moveDraftUntilValid(page, cameraControlName);
    const preview = await requireRoadDraft(page);
    expect(preview.profile).toBe(expectedProfile);
    expect(preview.isPreviewValid).toBe(true);

    if (attachScreenshots) {
        const orientation = getMobileOrientation(testInfo);
        await attachCanvasScreenshot(
            page,
            testInfo,
            `${orientation}-straight-preview`,
        );
    }

    await touchButton(page, 'Build road');
    await expect
        .poll(async () => (await inspectRoadNetwork(page)).segments.length)
        .toBe(previousSegmentCount + 1);
    const network = await inspectRoadNetwork(page);
    expect(network.segments.at(-1)?.profile).toBe(expectedProfile);

    if (attachScreenshots) {
        const orientation = getMobileOrientation(testInfo);
        await attachCanvasScreenshot(
            page,
            testInfo,
            `${orientation}-straight-committed`,
        );
    }

    return network;
}

async function beginTouchDraft(page: Page): Promise<void> {
    await tapCanvasCenter(page);
    await touchButton(page, 'Set start');
    await expect
        .poll(async () => (await inspectRoadEditor(page)).draft?.points.length)
        .toBe(1);
}

async function moveDraftUntilValid(
    page: Page,
    cameraControlName: string,
): Promise<void> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
        const draft = await requireRoadDraft(page);
        const startPoint = draft.points[0];
        const previewPoint = draft.previewPoint;
        if (
            startPoint !== undefined &&
            previewPoint !== null &&
            draft.isPreviewValid === true &&
            getRoadPointDistance(startPoint, previewPoint) > 4
        ) {
            return;
        }

        await moveDraftPreview(page, cameraControlName);
    }

    const draft = await requireRoadDraft(page);
    expect(draft.isPreviewValid).toBe(true);
    const startPoint = draft.points[0];
    expect(startPoint).toBeDefined();
    expect(draft.previewPoint).not.toBeNull();
    if (startPoint !== undefined && draft.previewPoint !== null) {
        expect(
            getRoadPointDistance(startPoint, draft.previewPoint),
        ).toBeGreaterThan(4);
    }
}

async function moveDraftPreview(
    page: Page,
    cameraControlName: string,
): Promise<void> {
    const previousDraft = await requireRoadDraft(page);
    const previousPoint =
        previousDraft.previewPoint ?? previousDraft.points.at(-1) ?? null;
    await touchButton(page, cameraControlName);
    await expect
        .poll(async () => {
            const currentDraft = (await inspectRoadEditor(page)).draft;
            const nextPoint = currentDraft?.previewPoint ?? null;

            return (
                previousPoint !== null &&
                nextPoint !== null &&
                getRoadPointDistance(previousPoint, nextPoint)
            );
        })
        .toBeGreaterThan(0.5);
}

async function centerRoadPointOnCrosshair(
    page: Page,
    roadPoint: E2ERoadPoint,
): Promise<void> {
    const canvasBounds = await page.locator('canvas').boundingBox();
    expect(canvasBounds).not.toBeNull();
    if (canvasBounds === null) {
        throw new Error('The mobile editor Canvas has no visible bounds.');
    }
    const center = {
        x: canvasBounds.x + canvasBounds.width / 2,
        y: canvasBounds.y + canvasBounds.height / 2,
    };
    const directions = [
        { button: 'Pan map up', opposite: 'Pan map down' },
        { button: 'Pan map down', opposite: 'Pan map up' },
        { button: 'Pan map left', opposite: 'Pan map right' },
        { button: 'Pan map right', opposite: 'Pan map left' },
    ] as const;

    for (let step = 0; step < 12; step += 1) {
        const currentPoint = await projectRoadPoint(page, roadPoint);
        expect(currentPoint).not.toBeNull();
        if (currentPoint === null) {
            throw new Error(
                'The target road point is outside the mobile view.',
            );
        }
        const currentDistance = getScreenPointDistance(currentPoint, center);
        if (currentDistance <= 12) {
            return;
        }

        let improved = false;
        for (const direction of directions) {
            await touchButton(page, direction.button);
            await page.waitForTimeout(450);
            const nextPoint = await projectRoadPoint(page, roadPoint);
            expect(nextPoint).not.toBeNull();
            if (nextPoint === null) {
                throw new Error(
                    'The target road point is outside the mobile view.',
                );
            }
            const nextDistance = getScreenPointDistance(nextPoint, center);
            if (nextDistance + 1 < currentDistance) {
                improved = true;
                break;
            }

            await touchButton(page, direction.opposite);
            await page.waitForTimeout(450);
        }
        expect(improved).toBe(true);
    }

    const finalPoint = await projectRoadPoint(page, roadPoint);
    expect(finalPoint).not.toBeNull();
    if (finalPoint !== null) {
        expect(getScreenPointDistance(finalPoint, center)).toBeLessThanOrEqual(
            12,
        );
    }
}

async function selectRoadToolByTouch(
    page: Page,
    toolName: string,
): Promise<void> {
    const toolButton = page.getByRole('button', {
        name: toolName,
        exact: true,
    });
    if (!(await toolButton.isVisible())) {
        const returnButton = page.getByRole('button', {
            name: 'Return to tool selection',
        });
        if (await returnButton.isVisible()) {
            await touchButton(page, 'Return to tool selection');
        } else {
            await touchButton(page, 'Roads');
        }
    }
    await touchButton(page, toolName);
    const selectedProfile = (await inspectRoadEditor(page)).selectedRoadProfile;
    if (toolName === 'Five-lane road 2+3') {
        expect([
            'asymmetric-2-forward-3-backward',
            'asymmetric-3-forward-2-backward',
        ]).toContain(selectedProfile);
    } else {
        expect(selectedProfile).toBe(getProfileForTool(toolName));
    }
}

function getProfileForTool(toolName: string): string {
    switch (toolName) {
        case 'Three-lane road 1+2':
            return 'asymmetric-1-forward-2-backward';
        case 'Five-lane road 2+3':
            return 'asymmetric-2-forward-3-backward';
        case 'Two-lane road':
            return 'two-lane';
        case 'Four-lane road':
            return 'four-lane';
        default:
            throw new Error(`Unsupported mobile road tool: ${toolName}`);
    }
}

async function tapCanvasCenter(page: Page): Promise<void> {
    const canvasBounds = await page.locator('canvas').boundingBox();
    expect(canvasBounds).not.toBeNull();
    if (canvasBounds === null) {
        throw new Error('The mobile editor Canvas has no visible bounds.');
    }
    await page.touchscreen.tap(
        canvasBounds.x + canvasBounds.width / 2,
        canvasBounds.y + canvasBounds.height / 2,
    );
}

async function touchButton(page: Page, accessibleName: string): Promise<void> {
    const button = page.getByRole('button', {
        name: accessibleName,
        exact: true,
    });
    await expect(button).toBeVisible();
    const bounds = await button.boundingBox();
    expect(bounds).not.toBeNull();
    if (bounds === null) {
        throw new Error(`The mobile "${accessibleName}" button has no bounds.`);
    }
    await page.touchscreen.tap(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2,
    );
}

async function assertButtonFitsViewport(
    page: Page,
    accessibleName: string,
): Promise<void> {
    const button = page.getByRole('button', {
        name: accessibleName,
        exact: true,
    });
    await expect(button).toBeVisible();
    const bounds = await button.boundingBox();
    const viewport = await page.evaluate(() => ({
        height: window.innerHeight,
        width: window.innerWidth,
    }));
    expect(bounds).not.toBeNull();
    if (bounds === null) {
        throw new Error(`The mobile "${accessibleName}" button has no bounds.`);
    }
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
}

async function expectMobileViewport(
    page: Page,
    orientation: 'landscape' | 'portrait',
): Promise<void> {
    await expect
        .poll(() =>
            page.evaluate(
                (expectedOrientation) =>
                    window.matchMedia(`(orientation: ${expectedOrientation})`)
                        .matches &&
                    navigator.maxTouchPoints > 0 &&
                    window.matchMedia('(pointer: coarse)').matches,
                orientation,
            ),
        )
        .toBe(true);
    await expect(
        page.getByRole('navigation', { name: 'Editor tool categories' }),
    ).toBeVisible();
}

function getMobileOrientation(testInfo: TestInfo): 'landscape' | 'portrait' {
    expect(MOBILE_PROJECTS).toContain(testInfo.project.name);
    return testInfo.project.name === 'chromium-mobile-landscape'
        ? 'landscape'
        : 'portrait';
}

async function projectOrigin(page: Page): Promise<E2EScreenPoint | null> {
    return page.evaluate(
        () => window.traffitect?.projectRoadPoint({ x: 0, z: 0 }) ?? null,
    );
}

async function projectRoadPoint(
    page: Page,
    point: E2ERoadPoint,
): Promise<E2EScreenPoint | null> {
    return page.evaluate(
        (roadPoint) => window.traffitect?.projectRoadPoint(roadPoint) ?? null,
        point,
    );
}

function getScreenPointDistance(
    firstPoint: E2EScreenPoint | null,
    secondPoint: E2EScreenPoint | null,
): number {
    return firstPoint === null || secondPoint === null
        ? 0
        : Math.hypot(
              firstPoint.x - secondPoint.x,
              firstPoint.y - secondPoint.y,
          );
}

async function dispatchTouchSwipe(
    page: Page,
    startPoint: E2EScreenPoint,
    endPoint: E2EScreenPoint,
): Promise<void> {
    const session = await page.context().newCDPSession(page);
    const stepCount = 6;

    try {
        await session.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [{ x: startPoint.x, y: startPoint.y, id: 1 }],
        });
        for (let step = 1; step <= stepCount; step += 1) {
            const progress = step / stepCount;
            await session.send('Input.dispatchTouchEvent', {
                type: 'touchMove',
                touchPoints: [
                    {
                        x:
                            startPoint.x +
                            (endPoint.x - startPoint.x) * progress,
                        y:
                            startPoint.y +
                            (endPoint.y - startPoint.y) * progress,
                        id: 1,
                    },
                ],
            });
        }
        await session.send('Input.dispatchTouchEvent', {
            type: 'touchEnd',
            touchPoints: [],
        });
    } finally {
        await session.detach();
    }
}

async function requireRoadDraft(
    page: Page,
): Promise<NonNullable<E2ERoadEditorSnapshot['draft']>> {
    const draft = (await inspectRoadEditor(page)).draft;
    if (draft === null) {
        throw new Error('Expected an active mobile road construction draft.');
    }
    return draft;
}

function assertProfileLaneOrientations(network: E2ERoadNetworkSnapshot): void {
    for (const segment of network.segments) {
        const expectedCounts = PROFILE_LANES[segment.profile];
        if (expectedCounts === undefined) {
            continue;
        }
        const segmentLanes = network.lanes.filter(
            (lane) => lane.segmentId === segment.id,
        );
        expect(
            segmentLanes.filter((lane) => lane.direction === 'forward'),
        ).toHaveLength(expectedCounts.forward);
        expect(
            segmentLanes.filter((lane) => lane.direction === 'backward'),
        ).toHaveLength(expectedCounts.backward);
    }
}

function assertCurvedPoints(
    startPoint: E2ERoadPoint | undefined,
    controlPoint: E2ERoadPoint | undefined,
    endPoint: E2ERoadPoint | null,
): void {
    expect(startPoint).toBeDefined();
    expect(controlPoint).toBeDefined();
    expect(endPoint).not.toBeNull();
    if (
        startPoint === undefined ||
        controlPoint === undefined ||
        endPoint === null
    ) {
        return;
    }
    const crossProduct =
        (controlPoint.x - startPoint.x) * (endPoint.z - startPoint.z) -
        (controlPoint.z - startPoint.z) * (endPoint.x - startPoint.x);
    expect(Math.abs(crossProduct)).toBeGreaterThan(1);
}

function getRoadPointDistance(
    firstPoint: E2ERoadPoint,
    secondPoint: E2ERoadPoint,
): number {
    return Math.hypot(
        firstPoint.x - secondPoint.x,
        firstPoint.z - secondPoint.z,
    );
}

async function attachCanvasScreenshot(
    page: Page,
    testInfo: TestInfo,
    name: string,
): Promise<void> {
    await testInfo.attach(name, {
        body: await page.screenshot(),
        contentType: 'image/png',
    });
}
