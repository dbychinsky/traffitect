import { expect, type Page, type TestInfo } from '@playwright/test';

/**
 * Selects an asymmetric profile from the road catalogue.
 */
export type AsymmetricRoadTool = 'Three-lane road 1+2' | 'Five-lane road 2+3';
export type StandardRoadTool =
    'One-lane road' | 'Two-lane road' | 'Four-lane road' | 'Highway';

/**
 * Map file of North Village, a network that only tests use.
 */
export const NORTH_VILLAGE_FILE: string =
    'src/test/fixtures/north-village.json';

/**
 * Names tracked screenshots captured during real road construction.
 */
export interface RoadConstructionScreenshotPaths {
    readonly committedPath: string;
    readonly previewPath: string;
}

/**
 * Captures a console error or uncaught browser exception.
 */
export interface BrowserError {
    readonly source: 'console' | 'page';
    readonly message: string;
}

/**
 * Waits for the real editor Canvas and its development-only read APIs.
 */
export async function openCleanEditor(page: Page): Promise<void> {
    await page.goto('/');
    await expect(page.locator('canvas')).toBeVisible();
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    window.traffitect?.projectRoadPoint({ x: 0, z: 0 }) ?? null,
            ),
        )
        .not.toBeNull();
}

/**
 * Opens the menu that holds scenario and simulation options.
 */
export async function openGameModeMenu(page: Page): Promise<void> {
    const toggle = page.getByRole('button', { name: /^Game mode: / });

    if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
        await toggle.click();
    }
    await expect(page.getByRole('region', { name: 'Game mode' })).toBeVisible();
}

/**
 * Loads the bundled town through the game mode menu.
 *
 * The caller accepts the confirmation dialog.
 */
export async function loadPineCreek(page: Page): Promise<void> {
    await openGameModeMenu(page);
    await page.getByRole('button', { name: 'Load Pine Creek' }).click();
    await expect(
        page.getByRole('button', { name: 'Game mode: Pine Creek' }),
    ).toBeVisible();
}

/**
 * Imports North Village, a small network with goals that only tests use.
 *
 * The mobile interface has no map import, so a mobile page switches to the
 * desktop interface for this step. The caller accepts the confirmation dialog.
 */
export async function loadNorthVillage(page: Page): Promise<void> {
    const options = page.getByRole('button', { name: 'Options', exact: true });
    const interfaceMode = page.getByRole('combobox', {
        name: 'Interface mode',
    });
    const isMobile: boolean = await options.isVisible();
    if (isMobile) {
        await options.click();
        await interfaceMode.selectOption('desktop');
    }

    await page.getByRole('button', { name: 'Import and export' }).click();
    await page.getByLabel('Map file').setInputFiles(NORTH_VILLAGE_FILE);
    await expect(
        page.getByRole('button', { name: 'Game mode: North Village' }),
    ).toBeVisible();

    if (isMobile) {
        await page.getByRole('button', { name: 'Diagnostics' }).click();
        await interfaceMode.selectOption('auto');
    }
    await expect(
        page.getByRole('button', { name: 'Game mode: North Village' }),
    ).toBeVisible();
}

/**
 * Restarts the active scenario through the game mode menu.
 */
export async function restartScenario(page: Page): Promise<void> {
    await openGameModeMenu(page);
    await page.getByRole('button', { name: 'Restart scenario' }).click();
}

/**
 * Leaves the active scenario through the game mode menu.
 */
export async function returnToSandbox(page: Page): Promise<void> {
    await openGameModeMenu(page);
    await page.getByRole('button', { name: 'Return to Sandbox' }).click();
}

/**
 * Selects a road profile through the Roads catalogue.
 */
export async function selectRoadTool(
    page: Page,
    tool: AsymmetricRoadTool | StandardRoadTool,
): Promise<void> {
    const toolCard = page.getByRole('button', { name: tool, exact: true });

    if (!(await toolCard.isVisible())) {
        await page.getByRole('button', { name: 'Roads', exact: true }).click();
    }

    await toolCard.click();
    await expect(toolCard).toHaveAttribute('aria-pressed', 'true');
}

/**
 * Selects the road removal tool through the demolition catalogue.
 */
export async function selectRoadRemovalTool(page: Page): Promise<void> {
    const toolCard = page.getByRole('button', {
        name: 'Remove road section',
        exact: true,
    });

    if (!(await toolCard.isVisible())) {
        await page.getByRole('button', { name: 'Remove', exact: true }).click();
    }

    await toolCard.click();
    await expect(toolCard).toHaveAttribute('aria-pressed', 'true');
}

/**
 * Selects a construction shape through Road settings.
 */
export async function selectConstructionShape(
    page: Page,
    shape: 'Straight construction' | 'Curved construction',
): Promise<void> {
    await page.getByRole('button', { name: shape, exact: true }).click();
    await expect(page.getByRole('button', { name: shape })).toHaveAttribute(
        'aria-pressed',
        'true',
    );
}

/**
 * Reverses the selected asymmetric profile through Road settings.
 */
export async function reverseAsymmetricOrientation(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Reverse asymmetry' }).click();
}

/**
 * Converts a world point through the live camera into Canvas CSS pixels.
 */
export async function worldToCanvasPoint(
    page: Page,
    point: E2ERoadPoint,
): Promise<E2EScreenPoint> {
    const screenPoint = await page.evaluate(
        (roadPoint) => window.traffitect?.projectRoadPoint(roadPoint) ?? null,
        point,
    );

    if (screenPoint === null) {
        throw new Error(
            `Road point (${point.x}, ${point.z}) is outside the camera view.`,
        );
    }

    return screenPoint;
}

/**
 * Constructs a straight road using real Canvas pointer input.
 */
export async function constructRoad(
    page: Page,
    testInfo: TestInfo,
    start: E2ERoadPoint,
    end: E2ERoadPoint,
    expectedProfile: string,
    expectedSegmentCount: number,
    screenshotPaths?: RoadConstructionScreenshotPaths,
): Promise<void> {
    const startPoint = await worldToCanvasPoint(page, start);
    const endPoint = await worldToCanvasPoint(page, end);

    await page.mouse.click(startPoint.x, startPoint.y);
    await page.mouse.move(endPoint.x, endPoint.y);
    await expect
        .poll(() =>
            page.evaluate(() => {
                const draft = window.traffitect?.inspectRoadEditor().draft;

                return draft === null || draft === undefined
                    ? null
                    : {
                          profile: draft.profile,
                          hasPreviewPoint: draft.previewPoint !== null,
                          isPreviewValid: draft.isPreviewValid,
                      };
            }),
        )
        .toEqual({
            profile: expectedProfile,
            hasPreviewPoint: true,
            isPreviewValid: true,
        });

    await attachCanvasScreenshot(page, testInfo, 'road-preview');
    if (screenshotPaths !== undefined) {
        await page.screenshot({ path: screenshotPaths.previewPath });
    }
    await page.mouse.click(endPoint.x, endPoint.y);
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(expectedSegmentCount);

    const network = await readExportedNetwork(page);
    expect(network.segments.at(-1)?.profile).toBe(expectedProfile);
    await attachCanvasScreenshot(page, testInfo, 'road-committed');
    if (screenshotPaths !== undefined) {
        await page.screenshot({ path: screenshotPaths.committedPath });
    }
}

/**
 * Constructs a curved road with real Canvas pointer input.
 */
export async function constructCurvedRoad(
    page: Page,
    testInfo: TestInfo,
    start: E2ERoadPoint,
    controlPoint: E2ERoadPoint,
    end: E2ERoadPoint,
    expectedProfile: string,
): Promise<void> {
    const startPoint = await worldToCanvasPoint(page, start);
    const controlScreenPoint = await worldToCanvasPoint(page, controlPoint);
    const endPoint = await worldToCanvasPoint(page, end);

    await page.mouse.click(startPoint.x, startPoint.y);
    await page.mouse.click(controlScreenPoint.x, controlScreenPoint.y);
    await page.mouse.move(endPoint.x, endPoint.y);
    await expect
        .poll(async () => {
            const draft = (await inspectRoadEditor(page)).draft;

            if (draft === null) {
                return null;
            }

            return {
                profile: draft.profile,
                pointCount: draft.points.length,
                controlPoint: {
                    x: Math.round(draft.points[1]?.x ?? Number.NaN),
                    z: Math.round(draft.points[1]?.z ?? Number.NaN),
                },
                hasPreviewPoint: draft.previewPoint !== null,
                isPreviewValid: draft.isPreviewValid,
            };
        })
        .toEqual({
            profile: expectedProfile,
            pointCount: 2,
            controlPoint: { x: controlPoint.x, z: controlPoint.z },
            hasPreviewPoint: true,
            isPreviewValid: true,
        });

    await attachCanvasScreenshot(page, testInfo, 'curved-road-preview');
    await page.mouse.click(endPoint.x, endPoint.y);
    await expect
        .poll(async () => (await inspectRoadNetwork(page)).segments.length)
        .toBeGreaterThan(0);

    const network = await inspectRoadNetwork(page);
    const segment = network.segments.at(-1);
    expect(segment?.profile).toBe(expectedProfile);
    expect(segment?.controlPoint?.x).toBeCloseTo(controlPoint.x, 1);
    expect(segment?.controlPoint?.z).toBeCloseTo(controlPoint.z, 1);
    await attachCanvasScreenshot(page, testInfo, 'curved-road-committed');
}

/**
 * Uses touch input and the editor's confirmation controls on mobile layouts.
 */
export async function constructRoadByTouch(
    page: Page,
    start: E2ERoadPoint,
    end: E2ERoadPoint,
    expectedSegmentCount: number,
): Promise<void> {
    const startPoint = await worldToCanvasPoint(page, start);
    const endPoint = await worldToCanvasPoint(page, end);

    await page.touchscreen.tap(startPoint.x, startPoint.y);
    await page.getByRole('button', { name: 'Set start' }).click();
    await page.touchscreen.tap(endPoint.x, endPoint.y);
    await page.getByRole('button', { name: 'Build road' }).click();
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(expectedSegmentCount);
}

/**
 * Reads network data from the development-only export without changing it.
 */
export async function readExportedNetwork(
    page: Page,
): Promise<E2EExportedRoadNetwork> {
    const serializedNetwork = await page.evaluate(
        () => window.traffitect?.exportNetwork() ?? null,
    );

    if (serializedNetwork === null) {
        throw new Error('The development network export is unavailable.');
    }

    const parsedNetwork: unknown = JSON.parse(serializedNetwork);

    if (!isExportedRoadNetwork(parsedNetwork)) {
        throw new Error('The development network export has an invalid shape.');
    }

    return parsedNetwork;
}

/**
 * Reads a detached editor snapshot for preview assertions.
 */
export async function inspectRoadEditor(
    page: Page,
): Promise<E2ERoadEditorSnapshot> {
    const snapshot = await page.evaluate(
        () => window.traffitect?.inspectRoadEditor() ?? null,
    );

    if (snapshot === null) {
        throw new Error(
            'The development road editor inspector is unavailable.',
        );
    }

    return snapshot;
}

/**
 * Reads detached road topology and lane routing diagnostics.
 */
export async function inspectRoadNetwork(
    page: Page,
): Promise<E2ERoadNetworkSnapshot> {
    const snapshot = await page.evaluate(
        () => window.traffitect?.inspectRoadNetwork() ?? null,
    );

    if (snapshot === null) {
        throw new Error(
            'The development road network inspector is unavailable.',
        );
    }

    return snapshot;
}

/**
 * Reads a detached snapshot of active and completed automatic traffic.
 */
export async function inspectTrafficSession(
    page: Page,
): Promise<E2ETrafficSessionSnapshot> {
    const snapshot = await page.evaluate(
        () => window.traffitect?.inspectTrafficSession() ?? null,
    );

    if (snapshot === null) {
        throw new Error('The development traffic inspector is unavailable.');
    }

    return snapshot;
}

/**
 * Collects browser console errors and uncaught page exceptions.
 */
export function collectBrowserErrors(page: Page): BrowserError[] {
    const browserErrors: BrowserError[] = [];

    page.on('console', (message) => {
        if (message.type() === 'error') {
            browserErrors.push({
                source: 'console',
                message: message.text(),
            });
        }
    });
    page.on('pageerror', (error) => {
        browserErrors.push({ source: 'page', message: error.message });
    });

    return browserErrors;
}

/**
 * Picks one endpoint of manual Route A on the road.
 */
export async function selectManualRouteEndpoint(
    page: Page,
    endpoint: 'destination' | 'start',
    roadPoint: E2ERoadPoint,
): Promise<void> {
    await page
        .getByRole('button', { name: new RegExp(`Route A ${endpoint}`) })
        .click();
    const screenPoint = await worldToCanvasPoint(page, roadPoint);
    const canvasBounds = await page.locator('canvas').boundingBox();
    if (canvasBounds === null) {
        throw new Error(
            'The game Canvas is not available for route selection.',
        );
    }
    await page.locator('canvas').click({
        position: {
            x: screenPoint.x - canvasBounds.x,
            y: screenPoint.y - canvasBounds.y,
        },
    });
    await expect(
        page.getByRole('button', {
            name: new RegExp(`Route A ${endpoint} change`),
        }),
    ).toBeVisible();
}

/**
 * Counts the points whose rendered colour satisfies one road tint.
 *
 * Vehicles and markings may cover single points, so callers check a share.
 */
export async function countRoadTints(
    page: Page,
    points: readonly E2ERoadPoint[],
): Promise<Readonly<Record<'green' | 'grey' | 'red' | 'other', number>>> {
    const screenPoints: E2EScreenPoint[] = [];
    for (const point of points) {
        screenPoints.push(await worldToCanvasPoint(page, point));
    }
    const screenshot: string = (
        await page.screenshot({ scale: 'css' })
    ).toString('base64');

    return page.evaluate(
        async ({ image, pixels }) => {
            const picture = new Image();
            picture.src = `data:image/png;base64,${image}`;
            await picture.decode();
            const canvas = document.createElement('canvas');
            canvas.width = picture.width;
            canvas.height = picture.height;
            const context = canvas.getContext('2d');
            if (context === null) throw new Error('Expected a 2D context.');
            context.drawImage(picture, 0, 0);
            const counts = { green: 0, grey: 0, other: 0, red: 0 };
            for (const { x, y } of pixels) {
                const [red, green, blue] = context.getImageData(
                    Math.round(x),
                    Math.round(y),
                    1,
                    1,
                ).data;
                const spread: number =
                    Math.max(red, green, blue) - Math.min(red, green, blue);
                if (green > red * 1.4) counts.green += 1;
                else if (red > green * 1.8) counts.red += 1;
                else if (spread < 35 && red > 100 && red < 190)
                    counts.grey += 1;
                else counts.other += 1;
            }
            return counts;
        },
        { image: screenshot, pixels: screenPoints },
    );
}

/**
 * Expands the Traffic window when it is collapsed.
 */
export async function openTrafficWindow(page: Page): Promise<void> {
    const openTraffic = page.getByRole('button', {
        name: 'Open traffic controls',
    });

    if (await openTraffic.isVisible()) {
        await openTraffic.click();
    }
}

/**
 * Starts automatic traffic at high intensity and verifies a real spawn.
 */
export async function startAndObserveAutomaticTraffic(
    page: Page,
    testInfo: TestInfo,
    intensity: 'high' | 'low' | 'normal' = 'high',
): Promise<E2ETrafficSessionSnapshot> {
    await openTrafficWindow(page);
    await page.getByRole('button', { name: 'Automatic traffic' }).click();
    const intensitySlider = page.getByRole('slider', {
        name: 'Traffic intensity',
    });
    await intensitySlider.press('Home');
    if (intensity !== 'low') {
        await intensitySlider.press('ArrowRight');
    }
    if (intensity === 'high') {
        await intensitySlider.press('ArrowRight');
    }
    const intensityLabel: string =
        intensity.charAt(0).toUpperCase() + intensity.slice(1);
    await expect(page.getByText(intensityLabel, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Start traffic' }).click();
    await expect(page.getByText('Automatic traffic generating')).toBeVisible();

    try {
        await expect
            .poll(
                async () =>
                    (await inspectTrafficSession(page)).spawnAttemptCount,
                { timeout: 20_000 },
            )
            .toBeGreaterThan(0);
        await expect
            .poll(
                async () =>
                    (await inspectTrafficSession(page)).spawnedVehicleIds
                        .length,
                { timeout: 20_000 },
            )
            .toBeGreaterThan(0);
    } catch (error) {
        const snapshot: E2ETrafficSessionSnapshot =
            await inspectTrafficSession(page);
        await testInfo.attach('traffic-start-diagnostics', {
            body: JSON.stringify(snapshot, null, 2),
            contentType: 'application/json',
        });
        throw error;
    }

    return inspectTrafficSession(page);
}

function isExportedRoadNetwork(
    value: unknown,
): value is E2EExportedRoadNetwork {
    if (
        typeof value !== 'object' ||
        value === null ||
        !('segments' in value) ||
        !Array.isArray(value.segments)
    ) {
        return false;
    }

    return value.segments.every(
        (segment: unknown) =>
            typeof segment === 'object' &&
            segment !== null &&
            'id' in segment &&
            typeof segment.id === 'string' &&
            'profile' in segment &&
            typeof segment.profile === 'string',
    );
}

async function attachCanvasScreenshot(
    page: Page,
    testInfo: TestInfo,
    name: string,
): Promise<void> {
    const screenshot = await page.screenshot();

    await testInfo.attach(name, {
        body: screenshot,
        contentType: 'image/png',
    });
}

/**
 * Reads placed depots with their resolved road access.
 */
export async function inspectDepots(
    page: Page,
): Promise<readonly E2EDepotSnapshot[]> {
    return page.evaluate(() => window.traffitect?.inspectDepots() ?? []);
}
