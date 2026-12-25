import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
    collectBrowserErrors,
    constructRoad,
    inspectRoadNetwork,
    inspectTrafficSession,
    openCleanEditor,
    readExportedNetwork,
    selectRoadTool,
    startAndObserveAutomaticTraffic,
    type BrowserError,
    worldToCanvasPoint,
    loadNorthVillage,
    openGameModeMenu,
    openTrafficWindow,
    restartScenario,
} from './support/editor';

const AUTONOMOUS_LANE_CHANGE_LABEL: string =
    'Autonomous lane changes (experimental)';
/** Both trials are paused at this simulated time. */
const COMPARISON_SIMULATION_SECONDS: number = 46;
/** Ends sampling before the pause is timed, so timing does not affect it. */
const COMPARISON_PAUSE_LEAD_SECONDS: number = 1;
const MANUAL_TRAFFIC_SIMULATION_SECONDS: number = 12;
const TRAFFIC_SNAPSHOT_INTERVAL_MILLISECONDS: number = 200;
const MINIMUM_SECONDS_BETWEEN_LANE_CHANGES: number = 1;

test.use({ video: 'on', trace: 'on' });

test('Sandbox preserves active destinations and traffic during toggles and road edits', async ({
    page,
}, testInfo) => {
    test.setTimeout(120_000);
    const browserErrors: BrowserError[] = collectBrowserErrors(page);
    await openCleanEditor(page);

    await openGameModeMenu(page);
    const autonomousLaneChanges = page.getByRole('checkbox', {
        name: AUTONOMOUS_LANE_CHANGE_LABEL,
    });
    await expect(autonomousLaneChanges).not.toBeChecked();
    await selectRoadTool(page, 'Four-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -14, z: 0 },
        { x: 14, z: 0 },
        'four-lane',
        1,
    );

    await startAndObserveAutomaticTraffic(page, testInfo);
    const beforeEnable = await inspectTrafficSession(page);
    expect(beforeEnable.activeVehicles.length).toBeGreaterThan(0);
    expect(
        beforeEnable.activeVehicles.every(
            (vehicle) => vehicle.destination !== null,
        ),
    ).toBe(true);

    await openGameModeMenu(page);
    await autonomousLaneChanges.check();
    await expect(autonomousLaneChanges).toBeChecked();
    const afterEnable = await inspectTrafficSession(page);
    expectContinuousTraffic(beforeEnable, afterEnable);

    await autonomousLaneChanges.uncheck();
    await expect(autonomousLaneChanges).not.toBeChecked();
    const afterDisable = await inspectTrafficSession(page);
    expectContinuousTraffic(afterEnable, afterDisable);
    expectNoTrafficConflicts(afterDisable);

    await page.getByRole('button', { name: 'Stop spawning' }).click();
    const beforeRoadEdit = await inspectTrafficSession(page);
    const previousDestinations = getActiveDestinations(beforeRoadEdit);
    const previousSimulationTime: number = beforeRoadEdit.simulationTimeSeconds;
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: 14, z: 0 },
        { x: 14, z: -8 },
        'two-lane',
        2,
    );

    const afterRoadEdit = await inspectTrafficSession(page);
    expect(afterRoadEdit.simulationTimeSeconds).toBeGreaterThan(
        previousSimulationTime,
    );
    expect(afterRoadEdit.activeVehicles.length).toBeGreaterThan(0);
    expect(afterRoadEdit.blockingDiagnostics.deadlockedVehicleIds).toEqual([]);
    expectSurvivingDestinations(previousDestinations, afterRoadEdit);
    expectNoTrafficConflicts(afterRoadEdit);
    await attachTrafficEvidence(
        page,
        testInfo,
        'sandbox-live-road-edit',
        afterRoadEdit,
    );
    expect(browserErrors).toEqual([]);
});

test('North Village compares matched traffic with autonomy disabled and enabled', async ({
    page,
}, testInfo) => {
    test.setTimeout(240_000);
    const browserErrors: BrowserError[] = collectBrowserErrors(page);
    await openCleanEditor(page);

    await openGameModeMenu(page);
    const autonomousLaneChanges = page.getByRole('checkbox', {
        name: AUTONOMOUS_LANE_CHANGE_LABEL,
    });
    await expect(autonomousLaneChanges).not.toBeChecked();
    await confirmAndLoadNorthVillage(page);

    const disabledTrial: TrafficTrial = await runTrafficTrial(
        page,
        testInfo,
        'autonomy-disabled',
    );

    page.once('dialog', (dialog) => void dialog.accept());
    await restartScenario(page);
    await openGameModeMenu(page);
    await expect(autonomousLaneChanges).not.toBeChecked();
    await autonomousLaneChanges.check();

    const enabledTrial: TrafficTrial = await runTrafficTrial(
        page,
        testInfo,
        'autonomy-enabled',
    );
    expect(
        Math.abs(
            disabledTrial.finalSnapshot.simulationTimeSeconds -
                enabledTrial.finalSnapshot.simulationTimeSeconds,
        ),
    ).toBeLessThanOrEqual(0.25);
    expect(enabledTrial.finalSnapshot.scenarioDemand?.requestedTrips).toBe(
        disabledTrial.finalSnapshot.scenarioDemand?.requestedTrips,
    );
    expect(
        enabledTrial.finalSnapshot.scenarioDemand?.spawnedTrips,
    ).toBeGreaterThan(0);
    expect(enabledTrial.finalSnapshot.completedRouteCount).toBeGreaterThan(0);
    expect(enabledTrial.evidence.rapidLaneChangeStarts).toEqual([]);
    expect(disabledTrial.performance.sampleCount).toBeGreaterThan(0);
    expect(enabledTrial.performance.sampleCount).toBeGreaterThan(0);
    expect(browserErrors).toEqual([]);

    await testInfo.attach('north-village-matched-comparison', {
        body: JSON.stringify(
            {
                simulationSeconds: {
                    disabled: disabledTrial.finalSnapshot.simulationTimeSeconds,
                    enabled: enabledTrial.finalSnapshot.simulationTimeSeconds,
                },
                performance: {
                    disabled: disabledTrial.performance,
                    enabled: enabledTrial.performance,
                },
                disabled: summarizeTrafficTrial(disabledTrial),
                enabled: summarizeTrafficTrial(enabledTrial),
            },
            null,
            2,
        ),
        contentType: 'application/json',
    });
    await attachTrafficEvidence(
        page,
        testInfo,
        'north-village-autonomy-enabled',
        enabledTrial.finalSnapshot,
    );
});

for (const gameMode of ['Sandbox', 'North Village'] as const) {
    test(`${gameMode} rejects lane changes into an unsafe stopped queue`, async ({
        page,
    }, testInfo) => {
        test.setTimeout(180_000);
        const browserErrors: BrowserError[] = collectBrowserErrors(page);
        await openCleanEditor(page);

        await openGameModeMenu(page);
        const autonomousLaneChanges = page.getByRole('checkbox', {
            name: AUTONOMOUS_LANE_CHANGE_LABEL,
        });
        await expect(autonomousLaneChanges).not.toBeChecked();
        if (gameMode === 'North Village') {
            await confirmAndLoadNorthVillage(page);
        }

        const roadOffset: number = gameMode === 'Sandbox' ? 0 : 12;
        const expectedSegmentCount: number = gameMode === 'Sandbox' ? 2 : 18;
        await page.locator('canvas').hover();
        await page.mouse.wheel(0, 900);
        await selectRoadTool(page, 'Four-lane road');
        await constructRoad(
            page,
            testInfo,
            { x: -44, z: roadOffset },
            { x: 14, z: roadOffset },
            'four-lane',
            expectedSegmentCount - 1,
        );
        await selectRoadTool(page, 'Two-lane road');
        await constructRoad(
            page,
            testInfo,
            { x: 14, z: roadOffset },
            { x: 20, z: roadOffset },
            'two-lane',
            expectedSegmentCount,
        );
        const roadNetwork = await inspectRoadNetwork(page);
        const sourceSegmentId = roadNetwork.segments.at(-2)?.id;
        const destinationSegmentId = roadNetwork.segments.at(-1)?.id;
        if (
            sourceSegmentId === undefined ||
            destinationSegmentId === undefined
        ) {
            throw new Error(
                'The queue-avoidance roads were not added to the network.',
            );
        }
        const trafficDistributionRoute: ManualTrafficDistributionRoute =
            findManualTrafficDistributionRoute(
                roadNetwork,
                sourceSegmentId,
                destinationSegmentId,
            );
        await setLaneDividerDashed(
            page,
            sourceSegmentId,
            trafficDistributionRoute.sourceLane.index,
            getForwardLaneDividerBoundary(
                trafficDistributionRoute.sourceLane.index,
            ),
        );
        await configureManualTrafficDistributionRoute(
            page,
            trafficDistributionRoute,
        );

        const disabledTrial: ManualTrafficDistributionTrial =
            await runManualTrafficDistributionTrial(page, testInfo, 'disabled');
        await page.getByRole('button', { name: 'Reset', exact: true }).click();
        await expect
            .poll(
                async () => (await inspectTrafficSession(page)).activeVehicles,
            )
            .toHaveLength(0);

        await openGameModeMenu(page);
        await autonomousLaneChanges.check();
        await expect(autonomousLaneChanges).toBeChecked();
        const enabledTrial: ManualTrafficDistributionTrial =
            await runManualTrafficDistributionTrial(page, testInfo, 'enabled');

        expect(disabledTrial.trafficDistributionSamples).toBe(0);
        expect(
            disabledTrial.finalSnapshot.blockingDiagnostics.waitingVehicleIds,
        ).not.toHaveLength(0);
        expect(enabledTrial.trafficDistributionSamples).toBe(0);
        expect(enabledTrial.completedLaneChanges).toBe(0);
        expect(
            enabledTrial.finalSnapshot.activeVehicles.map(
                (vehicle) => vehicle.trafficDistributionDecision,
            ),
        ).toContain('lane-change-rejected:unsafe-source-leader');
        expect(
            enabledTrial.finalSnapshot.blockingDiagnostics.deadlockedVehicleIds,
        ).toEqual([]);
        expectNoTrafficConflicts(enabledTrial.finalSnapshot);
        expect(getSortedDestinations(enabledTrial.finalSnapshot)).toEqual(
            getSortedDestinations(disabledTrial.finalSnapshot),
        );
        expect(browserErrors).toEqual([]);
    });
}

interface TrafficTrial {
    readonly evidence: ManeuverEvidence;
    readonly finalSnapshot: E2ETrafficSessionSnapshot;
    readonly performance: TrafficPerformanceSummary;
    readonly samples: readonly E2ETrafficSessionSnapshot[];
}

interface PerformancePercentiles {
    readonly median: number;
    readonly p95: number;
}

interface TrafficPerformanceSummary {
    readonly activeVehicleCount: {
        readonly average: number;
        readonly maximum: number;
        readonly minimum: number;
    };
    readonly averageFramesPerSecond: number;
    readonly drawCallsMedian: number;
    readonly measurementDurationMilliseconds: number;
    readonly sampleCount: number;
    readonly simulationMilliseconds: PerformancePercentiles;
    readonly trianglesMedian: number;
    readonly vehicleSystemMilliseconds: PerformancePercentiles;
    readonly renderLoopMilliseconds: PerformancePercentiles;
}

interface ManeuverEvidence {
    readonly laneChangeSamples: number;
    readonly overtakingSamples: number;
    readonly rapidLaneChangeStarts: readonly string[];
    readonly trafficDistributionSamples: number;
    readonly turnPreparationSamples: number;
}

interface ManualTrafficDistributionTrial {
    readonly completedLaneChanges: number;
    readonly finalSnapshot: E2ETrafficSessionSnapshot;
    readonly trafficDistributionSamples: number;
}

interface ManualTrafficDistributionRoute {
    readonly adjacentLane: E2ERoadNetworkSnapshot['lanes'][number];
    readonly destinationLane: E2ERoadNetworkSnapshot['lanes'][number];
    readonly sourceLane: E2ERoadNetworkSnapshot['lanes'][number];
}

async function confirmAndLoadNorthVillage(page: Page): Promise<void> {
    page.once('dialog', (dialog) => void dialog.accept());
    await loadNorthVillage(page);
    await expect(
        page.getByText('North Village', { exact: true }),
    ).toBeVisible();
}

async function configureManualTrafficDistributionRoute(
    page: Page,
    route: ManualTrafficDistributionRoute,
): Promise<void> {
    await openTrafficWindow(page);
    await page.getByRole('button', { name: 'Manual routes' }).click();
    const routeStart = route.sourceLane.centerline[0];
    const routeDestination = route.destinationLane.centerline.at(-1);
    if (routeStart === undefined || routeDestination === undefined) {
        throw new Error('The queue-avoidance lane is unavailable.');
    }
    await selectManualRouteEndpoint(page, 'start', routeStart);
    await selectManualRouteEndpoint(page, 'destination', routeDestination);

    const routeControls = page.getByRole('region', {
        name: 'Vehicle route controls',
    });
    const routeA = routeControls.getByRole('group', { name: 'Route A' });
    await expect(routeA).toContainText('Ready');
    await expect(
        routeA.getByRole('slider', { name: 'Route A vehicle count' }),
    ).toHaveValue('5');
}

function findManualTrafficDistributionRoute(
    network: E2ERoadNetworkSnapshot,
    sourceSegmentId: string,
    destinationSegmentId: string,
): ManualTrafficDistributionRoute {
    const sourceLanes = network.lanes.filter(
        (lane) =>
            lane.segmentId === sourceSegmentId && lane.direction === 'forward',
    );
    const destinationLanes = network.lanes.filter(
        (lane) =>
            lane.segmentId === destinationSegmentId &&
            lane.direction === 'forward',
    );
    for (const sourceLane of sourceLanes) {
        const adjacentLane = sourceLanes.find(
            (lane) => lane.index === sourceLane.index + 1,
        );
        if (adjacentLane === undefined) continue;
        const destinationLane = findSharedStraightDestination(
            network,
            sourceLane,
            adjacentLane,
            destinationLanes,
        );
        if (destinationLane !== undefined) {
            return { adjacentLane, destinationLane, sourceLane };
        }
    }
    throw new Error(
        `No adjacent straight route. Connections: ${JSON.stringify(
            network.connections.filter(
                (connection) =>
                    sourceLanes.some(
                        (lane) => lane.id === connection.sourceLaneId,
                    ) &&
                    destinationLanes.some(
                        (lane) => lane.id === connection.targetLaneId,
                    ),
            ),
        )}`,
    );
}

function findSharedStraightDestination(
    network: E2ERoadNetworkSnapshot,
    sourceLane: E2ERoadNetworkSnapshot['lanes'][number],
    adjacentLane: E2ERoadNetworkSnapshot['lanes'][number],
    destinationLanes: readonly E2ERoadNetworkSnapshot['lanes'][number][],
): E2ERoadNetworkSnapshot['lanes'][number] | undefined {
    for (const destinationLane of destinationLanes) {
        const sourceConnection = network.connections.find(
            (connection) =>
                connection.sourceLaneId === sourceLane.id &&
                connection.targetLaneId === destinationLane.id &&
                connection.movement === 'straight',
        );
        const adjacentConnection = network.connections.find(
            (connection) =>
                connection.sourceLaneId === adjacentLane.id &&
                connection.targetLaneId === destinationLane.id &&
                connection.movement === 'straight',
        );
        if (
            sourceConnection !== undefined &&
            adjacentConnection?.nodeId === sourceConnection.nodeId
        ) {
            return destinationLane;
        }
    }
    return undefined;
}

function getForwardLaneDividerBoundary(
    sourceLaneIndex: number,
): 'divider:0' | 'divider:1' | 'divider:2' {
    if (sourceLaneIndex !== 0) {
        throw new Error(
            'The two-way queue lane must be the outer forward lane.',
        );
    }
    return 'divider:1';
}

async function setLaneDividerDashed(
    page: Page,
    segmentId: string,
    sourceLaneIndex: number,
    boundary: 'divider:0' | 'divider:1' | 'divider:2',
): Promise<void> {
    const roadNetwork = await inspectRoadNetwork(page);
    const outerForwardLane = roadNetwork.lanes.find(
        (lane) =>
            lane.segmentId === segmentId &&
            lane.direction === 'forward' &&
            lane.index === sourceLaneIndex,
    );
    const innerForwardLane = roadNetwork.lanes.find(
        (lane) =>
            lane.segmentId === segmentId &&
            lane.direction === 'forward' &&
            lane.index === sourceLaneIndex + 1,
    );
    const outerCenterlinePoint =
        outerForwardLane === undefined
            ? null
            : getCenterlineMidpoint(outerForwardLane.centerline);
    const innerCenterlinePoint =
        innerForwardLane === undefined
            ? null
            : getCenterlineMidpoint(innerForwardLane.centerline);
    if (outerCenterlinePoint === null || innerCenterlinePoint === null) {
        throw new Error('The lane divider geometry is unavailable.');
    }

    const markingPoint: E2ERoadPoint = {
        x: (outerCenterlinePoint.x + innerCenterlinePoint.x) / 2,
        z: (outerCenterlinePoint.z + innerCenterlinePoint.z) / 2,
    };
    const laneLinesTool = page.getByRole('button', {
        name: 'Lane lines',
        exact: true,
    });
    if (!(await laneLinesTool.isVisible())) {
        await page
            .getByRole('button', { name: 'Markings', exact: true })
            .click();
    }
    await laneLinesTool.click();
    await page
        .getByRole('button', { exact: true, name: 'Dashed line' })
        .click();
    await page
        .getByRole('button', { name: 'Edit the whole segment line' })
        .click();
    const screenPoint = await worldToCanvasPoint(page, markingPoint);
    await page.mouse.click(screenPoint.x, screenPoint.y);
    await expect
        .poll(async () => {
            const network = await readExportedNetwork(page);
            return (
                network.markingConfiguration?.longitudinalMarkings?.find(
                    (marking) =>
                        marking.segmentId === segmentId &&
                        marking.boundary === boundary,
                )?.pattern ?? null
            );
        })
        .toBe('dashed');
    await selectRoadTool(page, 'Four-lane road');
}

function getCenterlineMidpoint(
    centerline: readonly E2ERoadPoint[],
): E2ERoadPoint | null {
    if (centerline.length === 0) return null;
    if (centerline.length === 1) return centerline[0] ?? null;

    const segmentLengths: number[] = [];
    let totalLength: number = 0;
    for (let index: number = 1; index < centerline.length; index += 1) {
        const previousPoint = centerline[index - 1];
        const currentPoint = centerline[index];
        if (previousPoint === undefined || currentPoint === undefined) {
            return null;
        }
        const segmentLength: number = Math.hypot(
            currentPoint.x - previousPoint.x,
            currentPoint.z - previousPoint.z,
        );
        segmentLengths.push(segmentLength);
        totalLength += segmentLength;
    }

    let remainingDistance: number = totalLength / 2;
    for (let index: number = 0; index < segmentLengths.length; index += 1) {
        const segmentLength = segmentLengths[index];
        const startPoint = centerline[index];
        const endPoint = centerline[index + 1];
        if (
            segmentLength === undefined ||
            startPoint === undefined ||
            endPoint === undefined
        ) {
            return null;
        }
        if (remainingDistance <= segmentLength) {
            const ratio: number =
                segmentLength === 0 ? 0 : remainingDistance / segmentLength;
            return {
                x: startPoint.x + (endPoint.x - startPoint.x) * ratio,
                z: startPoint.z + (endPoint.z - startPoint.z) * ratio,
            };
        }
        remainingDistance -= segmentLength;
    }

    return centerline.at(-1) ?? null;
}

async function selectManualRouteEndpoint(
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

async function runManualTrafficDistributionTrial(
    page: Page,
    testInfo: TestInfo,
    name: 'disabled' | 'enabled',
): Promise<ManualTrafficDistributionTrial> {
    await page.getByRole('button', { name: 'Start Route A' }).click();
    await expect
        .poll(
            async () =>
                (await inspectTrafficSession(page)).activeVehicles.length,
            { timeout: 20_000 },
        )
        .toBe(5);
    const initialSnapshot: E2ETrafficSessionSnapshot =
        await inspectTrafficSession(page);
    await expect
        .poll(
            async () =>
                (await inspectTrafficSession(page)).simulationTimeSeconds,
            { timeout: 10_000 },
        )
        .toBeGreaterThan(initialSnapshot.simulationTimeSeconds + 4);
    await page.getByRole('button', { name: 'Stop leader' }).click();
    await expect(
        page.getByRole('button', { name: 'Start leader' }),
    ).toBeVisible();

    const samples: E2ETrafficSessionSnapshot[] = [];
    const targetLaneByVehicleId: Map<string, string> = new Map();
    const observedLaneChangeVehicleIds: Set<string> = new Set();
    const completedLaneChangeVehicleIds: Set<string> = new Set();
    await expect
        .poll(
            async () => {
                const snapshot: E2ETrafficSessionSnapshot =
                    await inspectTrafficSession(page);
                recordManualTrafficSnapshot(
                    snapshot,
                    samples,
                    targetLaneByVehicleId,
                    observedLaneChangeVehicleIds,
                    completedLaneChangeVehicleIds,
                );
                return snapshot.simulationTimeSeconds;
            },
            {
                intervals: [TRAFFIC_SNAPSHOT_INTERVAL_MILLISECONDS],
                timeout: 45_000,
            },
        )
        .toBeGreaterThanOrEqual(
            initialSnapshot.simulationTimeSeconds +
                MANUAL_TRAFFIC_SIMULATION_SECONDS,
        );

    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const finalSnapshot: E2ETrafficSessionSnapshot =
        await inspectTrafficSession(page);
    await testInfo.attach(`${name}-manual-traffic-diagnostics`, {
        body: JSON.stringify(
            { initialSnapshot, finalSnapshot, samples },
            null,
            2,
        ),
        contentType: 'application/json',
    });
    await attachTrafficEvidence(
        page,
        testInfo,
        `${name}-manual-traffic`,
        finalSnapshot,
    );

    return {
        completedLaneChanges: completedLaneChangeVehicleIds.size,
        finalSnapshot,
        trafficDistributionSamples: observedLaneChangeVehicleIds.size,
    };
}

function recordManualTrafficSnapshot(
    snapshot: E2ETrafficSessionSnapshot,
    samples: E2ETrafficSessionSnapshot[],
    targetLaneByVehicleId: Map<string, string>,
    observedLaneChangeVehicleIds: Set<string>,
    completedLaneChangeVehicleIds: Set<string>,
): void {
    samples.push(snapshot);
    expectNoTrafficConflicts(snapshot);
    for (const vehicle of snapshot.activeVehicles) {
        if (vehicle.laneChange !== null && vehicle.overtakingPhase === null) {
            observedLaneChangeVehicleIds.add(vehicle.id);
            targetLaneByVehicleId.set(
                vehicle.id,
                vehicle.laneChange.targetLaneId,
            );
        }
        const targetLaneId: string | undefined = targetLaneByVehicleId.get(
            vehicle.id,
        );
        if (targetLaneId !== undefined && targetLaneId === vehicle.path?.id) {
            completedLaneChangeVehicleIds.add(vehicle.id);
        }
    }
}

function getSortedDestinations(
    snapshot: E2ETrafficSessionSnapshot,
): readonly E2ETrafficVehicle['destination'][] {
    return snapshot.activeVehicles
        .map((vehicle) => vehicle.destination)
        .sort((first, second) =>
            JSON.stringify(first).localeCompare(JSON.stringify(second)),
        );
}

async function runTrafficTrial(
    page: Page,
    testInfo: TestInfo,
    name: string,
): Promise<TrafficTrial> {
    const initialSnapshot: E2ETrafficSessionSnapshot =
        await startAndObserveAutomaticTraffic(page, testInfo, 'normal');
    const samples: E2ETrafficSessionSnapshot[] = [initialSnapshot];
    const performanceStartedAtMilliseconds: number =
        await startVehiclePerformanceMeasurement(page);

    await expect
        .poll(
            async () => {
                const snapshot: E2ETrafficSessionSnapshot =
                    await inspectTrafficSession(page);
                samples.push(snapshot);
                expectNoTrafficConflicts(snapshot);
                return snapshot.simulationTimeSeconds;
            },
            {
                intervals: [TRAFFIC_SNAPSHOT_INTERVAL_MILLISECONDS],
                timeout: 75_000,
            },
        )
        .toBeGreaterThanOrEqual(
            COMPARISON_SIMULATION_SECONDS - COMPARISON_PAUSE_LEAD_SECONDS,
        );

    const performance: TrafficPerformanceSummary =
        await stopVehiclePerformanceMeasurement(
            page,
            performanceStartedAtMilliseconds,
        );
    await pauseTrafficAt(page, COMPARISON_SIMULATION_SECONDS);
    await expect(
        page.getByRole('button', { name: 'Resume', exact: true }),
    ).toBeVisible();
    const finalSnapshot: E2ETrafficSessionSnapshot =
        await inspectTrafficSession(page);
    expect(finalSnapshot.blockingDiagnostics.deadlockedVehicleIds).toEqual([]);
    expect(finalSnapshot.activeVehicles.length).toBeGreaterThan(0);
    expect(
        finalSnapshot.activeVehicles.every(
            (vehicle) => vehicle.destination !== null,
        ),
    ).toBe(true);

    const evidence: ManeuverEvidence = summarizeManeuvers(samples);
    await testInfo.attach(`${name}-traffic-diagnostics`, {
        body: JSON.stringify(
            {
                evidence,
                initialSnapshot,
                finalSnapshot,
            },
            null,
            2,
        ),
        contentType: 'application/json',
    });
    await attachTrafficEvidence(page, testInfo, name, finalSnapshot);

    return { evidence, finalSnapshot, performance, samples };
}

/**
 * Pauses traffic in the first rendered frame at or after a simulated time.
 *
 * Polling from the test process would add an unpredictable delay, so the trials
 * would end at different simulated times.
 */
async function pauseTrafficAt(
    page: Page,
    simulationSeconds: number,
): Promise<void> {
    const pauseButton = await page
        .getByRole('button', { name: 'Pause', exact: true })
        .elementHandle();
    await page.waitForFunction(
        ({ button, targetSeconds }) => {
            const time: number =
                window.traffitect?.inspectTrafficSession()
                    ?.simulationTimeSeconds ?? 0;
            if (time < targetSeconds) return false;
            (button as HTMLButtonElement | null)?.click();
            return true;
        },
        { button: pauseButton, targetSeconds: simulationSeconds },
        { polling: 'raf', timeout: 20_000 },
    );
}

async function startVehiclePerformanceMeasurement(page: Page): Promise<number> {
    return await page.evaluate(() => {
        const performanceControls = window.__traffitectPerformance;
        if (performanceControls === undefined) {
            throw new Error('The vehicle performance harness is unavailable.');
        }
        performanceControls.start();
        return performance.now();
    });
}

async function stopVehiclePerformanceMeasurement(
    page: Page,
    startedAtMilliseconds: number,
): Promise<TrafficPerformanceSummary> {
    const measurement: {
        readonly durationMilliseconds: number;
        readonly snapshot: E2EVehiclePerformanceSnapshot;
    } = await page.evaluate((startTimeMilliseconds: number) => {
        const performanceControls = window.__traffitectPerformance;
        if (performanceControls === undefined) {
            throw new Error('The vehicle performance harness is unavailable.');
        }
        performanceControls.stop();
        return {
            durationMilliseconds: performance.now() - startTimeMilliseconds,
            snapshot: performanceControls.snapshot(),
        };
    }, startedAtMilliseconds);

    return summarizeVehiclePerformance(
        measurement.snapshot,
        measurement.durationMilliseconds,
    );
}

function summarizeVehiclePerformance(
    snapshot: E2EVehiclePerformanceSnapshot,
    measurementDurationMilliseconds: number,
): TrafficPerformanceSummary {
    const activeVehicleCounts: readonly number[] = snapshot.samples.map(
        (sample) => sample.activeVehicleCount,
    );
    const drawCallCounts: readonly number[] = snapshot.samples.map(
        (sample) => sample.drawCalls,
    );
    const triangleCounts: readonly number[] = snapshot.samples.map(
        (sample) => sample.triangles,
    );

    return {
        activeVehicleCount: {
            average: calculateAverage(activeVehicleCounts),
            maximum: Math.max(...activeVehicleCounts),
            minimum: Math.min(...activeVehicleCounts),
        },
        averageFramesPerSecond:
            snapshot.sampleCount / (measurementDurationMilliseconds / 1000),
        drawCallsMedian: calculatePercentiles(drawCallCounts).median,
        measurementDurationMilliseconds,
        sampleCount: snapshot.sampleCount,
        simulationMilliseconds: calculatePercentiles(
            snapshot.samples.map((sample) => sample.simulationMilliseconds),
        ),
        trianglesMedian: calculatePercentiles(triangleCounts).median,
        vehicleSystemMilliseconds: calculatePercentiles(
            snapshot.samples.map((sample) => sample.vehicleSystemMilliseconds),
        ),
        renderLoopMilliseconds: calculatePercentiles(
            snapshot.samples.map((sample) => sample.renderLoopMilliseconds),
        ),
    };
}

function calculateAverage(values: readonly number[]): number {
    if (values.length === 0) return 0;
    return values.reduce((total, value) => total + value, 0) / values.length;
}

function calculatePercentiles(
    values: readonly number[],
): PerformancePercentiles {
    const sortedValues: readonly number[] = [...values].sort(
        (first, second) => first - second,
    );
    return {
        median: getPercentile(sortedValues, 0.5),
        p95: getPercentile(sortedValues, 0.95),
    };
}

function getPercentile(
    sortedValues: readonly number[],
    percentile: number,
): number {
    if (sortedValues.length === 0) return 0;
    const index: number = Math.ceil(sortedValues.length * percentile) - 1;
    return sortedValues[index] ?? 0;
}

function expectContinuousTraffic(
    before: E2ETrafficSessionSnapshot,
    after: E2ETrafficSessionSnapshot,
): void {
    expect(after.simulationTimeSeconds).toBeGreaterThanOrEqual(
        before.simulationTimeSeconds,
    );
    expect(
        after.spawnedVehicleIds.slice(0, before.spawnedVehicleIds.length),
    ).toEqual(before.spawnedVehicleIds);
    expectSurvivingDestinations(getActiveDestinations(before), after);
}

function expectSurvivingDestinations(
    previousDestinations: ReadonlyMap<string, E2ETrafficVehicle['destination']>,
    current: E2ETrafficSessionSnapshot,
): void {
    for (const vehicle of current.activeVehicles) {
        const previousDestination:
            E2ETrafficVehicle['destination'] | undefined =
            previousDestinations.get(vehicle.id);
        if (previousDestination === undefined) continue;
        expect(vehicle.destination).toEqual(previousDestination);
    }
}

function getActiveDestinations(
    snapshot: E2ETrafficSessionSnapshot,
): ReadonlyMap<string, E2ETrafficVehicle['destination']> {
    return new Map(
        snapshot.activeVehicles.map((vehicle) => [
            vehicle.id,
            vehicle.destination,
        ]),
    );
}

function expectNoTrafficConflicts(snapshot: E2ETrafficSessionSnapshot): void {
    expect(
        snapshot.laneOccupancies.filter((occupancy) => !occupancy.success),
    ).toEqual([]);
    expect(snapshot.blockingDiagnostics.deadlockedVehicleIds).toEqual([]);
    expect(findOverlappingLaneOccupancies(snapshot)).toEqual([]);
    expect(findConflictingJunctionOccupancies(snapshot)).toEqual([]);
}

function findOverlappingLaneOccupancies(
    snapshot: E2ETrafficSessionSnapshot,
): readonly string[] {
    const overlapPairs: string[] = [];
    for (
        let firstIndex: number = 0;
        firstIndex < snapshot.laneOccupancies.length;
        firstIndex += 1
    ) {
        const firstResult = snapshot.laneOccupancies[firstIndex];
        if (firstResult?.success !== true) continue;
        for (
            let secondIndex: number = firstIndex + 1;
            secondIndex < snapshot.laneOccupancies.length;
            secondIndex += 1
        ) {
            const secondResult = snapshot.laneOccupancies[secondIndex];
            if (secondResult?.success !== true) continue;
            for (const first of firstResult.occupancies) {
                for (const second of secondResult.occupancies) {
                    if (
                        first.laneId === second.laneId &&
                        first.startDistance < second.endDistance &&
                        second.startDistance < first.endDistance
                    ) {
                        overlapPairs.push(
                            `${firstResult.vehicleId}:${secondResult.vehicleId}`,
                        );
                    }
                }
            }
        }
    }
    return overlapPairs;
}

function findConflictingJunctionOccupancies(
    snapshot: E2ETrafficSessionSnapshot,
): readonly string[] {
    const vehiclesByConnectionId: ReadonlyMap<string, readonly string[]> =
        groupVehiclesByConnection(snapshot.activeVehicles);
    return snapshot.conflictingConnectionPairs.flatMap((pair) => {
        const firstVehicleIds: readonly string[] =
            vehiclesByConnectionId.get(pair.firstConnectionId) ?? [];
        const secondVehicleIds: readonly string[] =
            vehiclesByConnectionId.get(pair.secondConnectionId) ?? [];
        return firstVehicleIds.flatMap((firstId) =>
            secondVehicleIds.map(
                (secondId) => `${pair.nodeId}:${firstId}:${secondId}`,
            ),
        );
    });
}

function groupVehiclesByConnection(
    vehicles: readonly E2ETrafficVehicle[],
): ReadonlyMap<string, readonly string[]> {
    const vehicleIdsByConnectionId: Map<string, string[]> = new Map();
    for (const vehicle of vehicles) {
        if (vehicle.path?.kind !== 'connection') continue;
        const vehicleIds: string[] =
            vehicleIdsByConnectionId.get(vehicle.path.id) ?? [];
        vehicleIds.push(vehicle.id);
        vehicleIdsByConnectionId.set(vehicle.path.id, vehicleIds);
    }
    return vehicleIdsByConnectionId;
}

function summarizeManeuvers(
    samples: readonly E2ETrafficSessionSnapshot[],
): ManeuverEvidence {
    let laneChangeSamples: number = 0;
    let turnPreparationSamples: number = 0;
    let trafficDistributionSamples: number = 0;
    let overtakingSamples: number = 0;
    let previousManeuvers: Map<string, string> = new Map();
    const lastStartSecondsByVehicleId: Map<string, number> = new Map();
    const rapidLaneChangeStarts: string[] = [];

    for (const snapshot of samples) {
        const nextManeuvers: Map<string, string> = new Map();
        for (const vehicle of snapshot.activeVehicles) {
            const laneChange = vehicle.laneChange;
            if (laneChange === null) {
                continue;
            }
            laneChangeSamples += 1;
            nextManeuvers.set(
                vehicle.id,
                `${laneChange.sourceLaneId}:${laneChange.targetLaneId}`,
            );
            const isTurnPreparation: boolean =
                vehicle.mandatoryTurnIntent?.steps.some(
                    (step) =>
                        step.kind === 'lane' &&
                        step.id === laneChange.targetLaneId,
                ) ?? false;
            if (isTurnPreparation) {
                turnPreparationSamples += 1;
            } else {
                trafficDistributionSamples += 1;
            }
            if (vehicle.overtakingPhase !== null) {
                overtakingSamples += 1;
            }

            const maneuverKey: string = nextManeuvers.get(vehicle.id) ?? '';
            if (previousManeuvers.get(vehicle.id) === maneuverKey) continue;
            const previousStartSeconds: number | undefined =
                lastStartSecondsByVehicleId.get(vehicle.id);
            if (
                previousStartSeconds !== undefined &&
                snapshot.simulationTimeSeconds - previousStartSeconds <
                    MINIMUM_SECONDS_BETWEEN_LANE_CHANGES
            ) {
                rapidLaneChangeStarts.push(vehicle.id);
            }
            lastStartSecondsByVehicleId.set(
                vehicle.id,
                snapshot.simulationTimeSeconds,
            );
        }
        previousManeuvers = nextManeuvers;
    }

    return {
        laneChangeSamples,
        overtakingSamples,
        rapidLaneChangeStarts,
        trafficDistributionSamples,
        turnPreparationSamples,
    };
}

function summarizeTrafficTrial(trial: TrafficTrial): {
    readonly completedRoutes: number;
    readonly laneChangeSamples: number;
    readonly overtakingSamples: number;
    readonly spawnedTrips: number;
    readonly trafficDistributionSamples: number;
    readonly turnPreparationSamples: number;
    readonly waitingVehicleIds: readonly string[];
} {
    return {
        completedRoutes: trial.finalSnapshot.completedRouteCount,
        laneChangeSamples: trial.evidence.laneChangeSamples,
        overtakingSamples: trial.evidence.overtakingSamples,
        spawnedTrips: trial.finalSnapshot.scenarioDemand?.spawnedTrips ?? 0,
        trafficDistributionSamples: trial.evidence.trafficDistributionSamples,
        turnPreparationSamples: trial.evidence.turnPreparationSamples,
        waitingVehicleIds:
            trial.finalSnapshot.blockingDiagnostics.waitingVehicleIds,
    };
}

async function attachTrafficEvidence(
    page: Page,
    testInfo: TestInfo,
    name: string,
    snapshot: E2ETrafficSessionSnapshot,
): Promise<void> {
    await testInfo.attach(`${name}-snapshot`, {
        body: JSON.stringify(snapshot, null, 2),
        contentType: 'application/json',
    });
    await testInfo.attach(`${name}-screenshot`, {
        body: await page.screenshot(),
        contentType: 'image/png',
    });
}
