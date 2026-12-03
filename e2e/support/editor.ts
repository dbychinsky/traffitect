import { expect, type Page, type TestInfo } from '@playwright/test';

/**
 * Selects an asymmetric profile from the road catalogue.
 */
export type AsymmetricRoadTool = 'Three-lane road 1+2' | 'Five-lane road 2+3';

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
 * Selects a road profile through the Roads catalogue.
 */
export async function selectRoadTool(
    page: Page,
    tool: AsymmetricRoadTool | 'Two-lane road',
): Promise<void> {
    const toolCard = page.getByRole('button', { name: tool, exact: true });

    if (!(await toolCard.isVisible())) {
        await page.getByRole('button', { name: 'Roads', exact: true }).click();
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
    await page.mouse.click(endPoint.x, endPoint.y);
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(expectedSegmentCount);

    const network = await readExportedNetwork(page);
    expect(network.segments.at(-1)?.profile).toBe(expectedProfile);
    await attachCanvasScreenshot(page, testInfo, 'road-committed');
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
 * Starts automatic traffic and waits for at least one active vehicle.
 */
export async function startAndObserveAutomaticTraffic(
    page: Page,
): Promise<number> {
    await page.getByRole('button', { name: 'Expand traffic window' }).click();
    await page.getByRole('button', { name: 'Automatic traffic' }).click();
    await page.getByRole('button', { name: 'Start traffic' }).click();
    await expect(
        page.getByRole('status', { name: 'Automatic traffic generating' }),
    ).toBeVisible();

    await expect
        .poll(async () => getActiveVehicleCount(page))
        .toBeGreaterThan(0);

    return getActiveVehicleCount(page);
}

async function getActiveVehicleCount(page: Page): Promise<number> {
    const activeVehicleSummary = page
        .getByRole('region', { name: 'Vehicle route controls' })
        .getByText(/Active vehicles:/);
    const summary: string | null = await activeVehicleSummary.textContent();
    const match = summary?.match(/Active vehicles:\s*(\d+)/);

    return match === undefined || match === null ? 0 : Number(match[1]);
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
