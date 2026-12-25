import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
    collectBrowserErrors,
    constructCurvedRoad,
    constructRoad,
    inspectRoadNetwork,
    inspectTrafficSession,
    openCleanEditor,
    reverseAsymmetricOrientation,
    selectConstructionShape,
    selectRoadTool,
    startAndObserveAutomaticTraffic,
    type BrowserError,
} from './support/editor';

const STRAIGHT_START: E2ERoadPoint = { x: -6, z: 0 };
const STRAIGHT_END: E2ERoadPoint = { x: 6, z: 0 };
const JUNCTION_DISTANCE: number = 3.5;

let browserErrors: BrowserError[] = [];

test.beforeEach(async ({ page }) => {
    browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
});

test.afterEach(() => {
    expect(browserErrors).toEqual([]);
});

test('A10 verifies automatic traffic movement and controls on a straight 1+2 road', async ({
    page,
}, testInfo) => {
    test.setTimeout(90_000);
    await buildStraightAsymmetricRoad(page, testInfo, false);
    const network = await inspectRoadNetwork(page);
    const initial = await startAndObserveAutomaticTraffic(page, testInfo);
    const firstVehicleId = initial.spawnedVehicleIds[0];
    expect(firstVehicleId).toBeDefined();
    const firstVehicle = initial.activeVehicles.find(
        (vehicle) => vehicle.id === firstVehicleId,
    );
    expect(firstVehicle?.path?.kind).toBe('lane');
    expect(firstVehicle?.position).not.toBeNull();
    if (firstVehicle === undefined || firstVehicle.position === null) {
        throw new Error(
            'The first automatic vehicle has no visible lane position.',
        );
    }
    const firstVehiclePosition = firstVehicle.position;

    const firstLane = network.lanes.find(
        (lane) => lane.id === firstVehicle.path?.id,
    );
    const startNode = network.nodes.find(
        (node) => node.id === firstLane?.startNodeId,
    );
    const endNode = network.nodes.find(
        (node) => node.id === firstLane?.endNodeId,
    );
    expect(firstLane).toBeDefined();
    expect(startNode).toBeDefined();
    expect(endNode).toBeDefined();
    const expectedDirection =
        Math.sign((endNode?.point.x ?? 0) - (startNode?.point.x ?? 0)) || 1;

    await expect
        .poll(
            async () => {
                const current = await inspectTrafficSession(page);
                const vehicle = current.activeVehicles.find(
                    (candidate) => candidate.id === firstVehicleId,
                );

                return (
                    expectedDirection *
                    ((vehicle?.position?.x ?? firstVehiclePosition.x) -
                        firstVehiclePosition.x)
                );
            },
            { timeout: 15_000 },
        )
        .toBeGreaterThan(0.2);
    await expect
        .poll(
            async () => (await inspectTrafficSession(page)).completedRouteCount,
            {
                timeout: 30_000,
            },
        )
        .toBeGreaterThan(0);
    await attachTrafficEvidence(page, testInfo, 'straight-1-plus-2-traffic');

    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(
        page.getByRole('button', { name: 'Resume', exact: true }),
    ).toBeVisible();
    const pausedSnapshot = await inspectTrafficSession(page);
    const pausedState = getObservableTrafficState(pausedSnapshot);
    const remainsPaused = await page.evaluate(async () => {
        const previous = window.traffitect?.inspectTrafficSession() ?? null;
        await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        const current = window.traffitect?.inspectTrafficSession() ?? null;

        return (
            previous?.simulationTimeSeconds ===
                current?.simulationTimeSeconds &&
            JSON.stringify(previous?.activeVehicles) ===
                JSON.stringify(current?.activeVehicles)
        );
    });
    expect(remainsPaused).toBe(true);
    expect(
        getObservableTrafficState(await inspectTrafficSession(page)),
    ).toEqual(pausedState);

    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    await expect
        .poll(
            async () =>
                (await inspectTrafficSession(page)).simulationTimeSeconds,
            { timeout: 10_000 },
        )
        .toBeGreaterThan(pausedSnapshot.simulationTimeSeconds);

    await stopSpawningAndDrainTraffic(
        page,
        testInfo,
        'straight-1-plus-2-drained',
    );
    await page.getByRole('button', { name: 'Reset vehicles' }).click();
    await expect
        .poll(async () => {
            const snapshot = await inspectTrafficSession(page);

            return {
                activeVehicleCount: snapshot.activeVehicles.length,
                completedRouteCount: snapshot.completedRouteCount,
                simulationTimeSeconds: snapshot.simulationTimeSeconds,
                spawnedVehicleCount: snapshot.spawnedVehicleIds.length,
            };
        })
        .toEqual({
            activeVehicleCount: 0,
            completedRouteCount: 0,
            simulationTimeSeconds: 0,
            spawnedVehicleCount: 0,
        });
    await testInfo.attach('straight-1-plus-2-reset-snapshot', {
        body: JSON.stringify(await inspectTrafficSession(page), null, 2),
        contentType: 'application/json',
    });
});

test('A10 preserves paused live traffic across road construction, Undo and Redo', async ({
    page,
}, testInfo) => {
    test.setTimeout(90_000);
    await buildStraightAsymmetricRoad(page, testInfo, false);
    await startAndObserveAutomaticTraffic(page, testInfo);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const beforeEdit = await inspectTrafficSession(page);
    const beforeVehicles = getLiveVehiclePositions(beforeEdit);
    const beforeSegmentCount = (await inspectRoadNetwork(page)).segments.length;
    expect(beforeVehicles.length).toBeGreaterThan(0);

    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -18, z: -8 },
        { x: -10, z: -8 },
        'two-lane',
        2,
    );
    await expect
        .poll(async () =>
            getLiveVehiclePositions(await inspectTrafficSession(page)),
        )
        .toEqual(beforeVehicles);
    expect((await inspectRoadNetwork(page)).segments).toHaveLength(
        beforeSegmentCount + 1,
    );

    await page.getByRole('button', { name: 'Undo last road action' }).click();
    await expect
        .poll(async () =>
            getLiveVehiclePositions(await inspectTrafficSession(page)),
        )
        .toEqual(beforeVehicles);
    expect((await inspectRoadNetwork(page)).segments).toHaveLength(
        beforeSegmentCount,
    );

    await page.getByRole('button', { name: 'Redo last road action' }).click();
    await expect
        .poll(async () =>
            getLiveVehiclePositions(await inspectTrafficSession(page)),
        )
        .toEqual(beforeVehicles);
    expect((await inspectRoadNetwork(page)).segments).toHaveLength(
        beforeSegmentCount + 1,
    );

    await testInfo.attach('live-road-edit-traffic-snapshot', {
        body: JSON.stringify(await inspectTrafficSession(page), null, 2),
        contentType: 'application/json',
    });
});

test('A10 moves and completes routes in the reversed straight 2+1 orientation', async ({
    page,
}, testInfo) => {
    test.setTimeout(90_000);
    await buildStraightAsymmetricRoad(page, testInfo, true);
    const network = await inspectRoadNetwork(page);
    const initial = await startAndObserveAutomaticTraffic(page, testInfo);
    const firstVehicleId = initial.spawnedVehicleIds[0];
    const firstVehicle = initial.activeVehicles.find(
        (vehicle) => vehicle.id === firstVehicleId,
    );
    expect(firstVehicle?.path?.kind).toBe('lane');
    expect(firstVehicle?.position).not.toBeNull();
    if (firstVehicle === undefined || firstVehicle.position === null) {
        throw new Error(
            'The first automatic vehicle has no visible lane position.',
        );
    }
    const firstVehiclePosition = firstVehicle.position;

    const lane = network.lanes.find(
        (candidate) => candidate.id === firstVehicle.path?.id,
    );
    const startNode = network.nodes.find(
        (node) => node.id === lane?.startNodeId,
    );
    const endNode = network.nodes.find((node) => node.id === lane?.endNodeId);
    expect(lane).toBeDefined();
    expect(startNode).toBeDefined();
    expect(endNode).toBeDefined();
    const direction =
        Math.sign((endNode?.point.x ?? 0) - (startNode?.point.x ?? 0)) || 1;

    await expect
        .poll(
            async () => {
                const vehicle = (
                    await inspectTrafficSession(page)
                ).activeVehicles.find(
                    (candidate) => candidate.id === firstVehicleId,
                );

                return (
                    direction *
                    ((vehicle?.position?.x ?? firstVehiclePosition.x) -
                        firstVehiclePosition.x)
                );
            },
            { timeout: 15_000 },
        )
        .toBeGreaterThan(0.2);
    await expect
        .poll(
            async () => (await inspectTrafficSession(page)).completedRouteCount,
            {
                timeout: 30_000,
            },
        )
        .toBeGreaterThan(0);
    await attachTrafficEvidence(page, testInfo, 'straight-2-plus-1-traffic');
    await stopSpawningAndDrainTraffic(
        page,
        testInfo,
        'straight-2-plus-1-drained',
    );
});

test('A10 spawns, moves and completes routes on a curved asymmetric road', async ({
    page,
}, testInfo) => {
    test.setTimeout(90_000);
    await selectRoadTool(page, 'Three-lane road 1+2');
    await selectConstructionShape(page, 'Curved construction');
    await constructCurvedRoad(
        page,
        testInfo,
        { x: -6, z: 0 },
        { x: 0, z: 3 },
        { x: 6, z: 0 },
        'asymmetric-1-forward-2-backward',
    );
    const network = await inspectRoadNetwork(page);
    expect(network.segments[0]?.controlPoint).not.toBeNull();
    const initial = await startAndObserveAutomaticTraffic(page, testInfo);
    expect(initial.spawnedVehicleIds.length).toBeGreaterThan(0);

    await expect
        .poll(
            async () => {
                const snapshot = await inspectTrafficSession(page);

                return snapshot.activeVehicles.some(
                    (vehicle) =>
                        vehicle.path?.kind === 'lane' &&
                        vehicle.position !== null &&
                        vehicle.progress > 0.25,
                );
            },
            { timeout: 15_000 },
        )
        .toBe(true);
    await expect
        .poll(
            async () => (await inspectTrafficSession(page)).completedRouteCount,
            {
                timeout: 30_000,
            },
        )
        .toBeGreaterThan(0);
    await attachTrafficEvidence(page, testInfo, 'curved-asymmetric-traffic');
    await stopSpawningAndDrainTraffic(
        page,
        testInfo,
        'curved-asymmetric-drained',
    );
});

test('A10 traverses a mixed-profile T-junction connection', async ({
    page,
}, testInfo) => {
    test.setTimeout(90_000);
    await buildMixedTJunction(page, testInfo);
    const network = await inspectRoadNetwork(page);
    const asymmetricConnectionIds = getAsymmetricJunctionConnectionIds(network);
    expect(asymmetricConnectionIds.size).toBeGreaterThan(0);
    const initial = await startAndObserveAutomaticTraffic(page, testInfo);
    expect(initial.spawnedVehicleIds.length).toBeGreaterThan(0);

    await expect
        .poll(
            async () =>
                (await inspectTrafficSession(page)).observedConnectionIds.some(
                    (connectionId) => asymmetricConnectionIds.has(connectionId),
                ),
            { timeout: 30_000 },
        )
        .toBe(true);
    await expectJunctionTrafficProgress(page);
    await attachTrafficEvidence(page, testInfo, 'mixed-t-junction-traffic');
    await stopSpawningAndDrainTraffic(
        page,
        testInfo,
        'mixed-t-junction-drained',
    );
});

test('A10 traverses a mixed-profile four-way connection', async ({
    page,
}, testInfo) => {
    test.setTimeout(90_000);
    await buildMixedFourWay(page, testInfo);
    const network = await inspectRoadNetwork(page);
    const asymmetricConnectionIds = getAsymmetricJunctionConnectionIds(network);
    expect(asymmetricConnectionIds.size).toBeGreaterThan(0);
    const initial = await startAndObserveAutomaticTraffic(page, testInfo);
    expect(initial.spawnedVehicleIds.length).toBeGreaterThan(0);

    await expect
        .poll(
            async () =>
                (await inspectTrafficSession(page)).observedConnectionIds.some(
                    (connectionId) => asymmetricConnectionIds.has(connectionId),
                ),
            { timeout: 30_000 },
        )
        .toBe(true);
    await expectJunctionTrafficProgress(page);
    await attachTrafficEvidence(page, testInfo, 'mixed-four-way-traffic');
    await stopSpawningAndDrainTraffic(page, testInfo, 'mixed-four-way-drained');
});

test('A10 admits concurrent vehicles safely at an asymmetric four-way junction', async ({
    page,
}, testInfo) => {
    test.setTimeout(90_000);
    await buildMixedFourWay(page, testInfo);
    const network = await inspectRoadNetwork(page);
    const junction = network.nodes.find(
        (node) => Math.hypot(node.point.x, node.point.z) < 0.5,
    );
    expect(junction).toBeDefined();
    const approachLaneIds = new Set(
        network.lanes
            .filter(
                (lane) =>
                    lane.startNodeId === junction?.id ||
                    lane.endNodeId === junction?.id,
            )
            .map((lane) => lane.id),
    );
    const initial = await startAndObserveAutomaticTraffic(page, testInfo);
    expect(initial.spawnedVehicleIds.length).toBeGreaterThan(0);
    expect(initial.conflictingConnectionPairs.length).toBeGreaterThan(0);

    await expect
        .poll(
            async () => {
                const snapshot = await inspectTrafficSession(page);
                const approachingVehicles = snapshot.activeVehicles.filter(
                    (vehicle) =>
                        vehicle.path?.kind === 'lane' &&
                        approachLaneIds.has(vehicle.path.id) &&
                        vehicle.position !== null &&
                        junction !== undefined &&
                        Math.hypot(
                            vehicle.position.x - junction.point.x,
                            vehicle.position.z - junction.point.z,
                        ) <= JUNCTION_DISTANCE,
                );

                assertNoConflictingConnectionOccupants(snapshot);
                expect(
                    snapshot.blockingDiagnostics.deadlockedVehicleIds,
                ).toEqual([]);
                return approachingVehicles.length;
            },
            { timeout: 30_000 },
        )
        .toBeGreaterThanOrEqual(2);
    const concurrentSnapshot = await inspectTrafficSession(page);
    const approachingVehicleCount = concurrentSnapshot.activeVehicles.filter(
        (vehicle) =>
            vehicle.path?.kind === 'lane' &&
            approachLaneIds.has(vehicle.path.id) &&
            vehicle.position !== null &&
            junction !== undefined &&
            Math.hypot(
                vehicle.position.x - junction.point.x,
                vehicle.position.z - junction.point.z,
            ) <= JUNCTION_DISTANCE,
    ).length;
    expect(approachingVehicleCount).toBeGreaterThanOrEqual(2);
    expect(
        concurrentSnapshot.junctionMetrics.totalJunctionAdmissions,
    ).toBeGreaterThan(0);
    expect(concurrentSnapshot.blockingDiagnostics.deadlockedVehicleIds).toEqual(
        [],
    );

    await expect
        .poll(
            async () => (await inspectTrafficSession(page)).completedRouteCount,
            {
                timeout: 30_000,
            },
        )
        .toBeGreaterThan(0);
    await attachTrafficEvidence(page, testInfo, 'concurrent-four-way-traffic');
    await stopSpawningAndDrainTraffic(
        page,
        testInfo,
        'concurrent-four-way-drained',
    );
});

async function buildStraightAsymmetricRoad(
    page: Page,
    testInfo: TestInfo,
    isReversed: boolean,
): Promise<void> {
    await selectRoadTool(page, 'Three-lane road 1+2');
    if (isReversed) {
        await reverseAsymmetricOrientation(page);
    }
    await constructRoad(
        page,
        testInfo,
        STRAIGHT_START,
        STRAIGHT_END,
        isReversed
            ? 'asymmetric-2-forward-1-backward'
            : 'asymmetric-1-forward-2-backward',
        1,
    );
}

async function buildMixedTJunction(
    page: Page,
    testInfo: TestInfo,
): Promise<void> {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: -8, z: 0 },
        { x: 8, z: 0 },
        'asymmetric-1-forward-2-backward',
        1,
    );
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: -8 },
        { x: 0, z: 0 },
        'two-lane',
        3,
    );
}

async function buildMixedFourWay(
    page: Page,
    testInfo: TestInfo,
): Promise<void> {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: -8, z: 0 },
        { x: 8, z: 0 },
        'asymmetric-1-forward-2-backward',
        1,
    );
    await selectRoadTool(page, 'Four-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: -8 },
        { x: 0, z: 8 },
        'four-lane',
        4,
    );
}

function getAsymmetricJunctionConnectionIds(
    network: E2ERoadNetworkSnapshot,
): ReadonlySet<string> {
    const asymmetricSegmentIds = new Set(
        network.segments
            .filter((segment) => segment.profile.startsWith('asymmetric-'))
            .map((segment) => segment.id),
    );
    const asymmetricLaneIds = new Set(
        network.lanes
            .filter((lane) => asymmetricSegmentIds.has(lane.segmentId))
            .map((lane) => lane.id),
    );
    const centerNode = network.nodes.find(
        (node) => Math.hypot(node.point.x, node.point.z) < 0.5,
    );

    return new Set(
        network.connections
            .filter(
                (connection) =>
                    connection.nodeId === centerNode?.id &&
                    (asymmetricLaneIds.has(connection.sourceLaneId) ||
                        asymmetricLaneIds.has(connection.targetLaneId)),
            )
            .map((connection) => connection.id),
    );
}

async function expectJunctionTrafficProgress(page: Page): Promise<void> {
    await expect
        .poll(
            async () => (await inspectTrafficSession(page)).completedRouteCount,
            { timeout: 30_000 },
        )
        .toBeGreaterThan(0);
    await expect
        .poll(async () => {
            const snapshot = await inspectTrafficSession(page);

            return snapshot.junctionMetrics.totalJunctionAdmissions;
        })
        .toBeGreaterThan(0);
    await expect
        .poll(
            async () =>
                (await inspectTrafficSession(page)).junctionMetrics
                    .successfulJunctionExits,
        )
        .toBeGreaterThan(0);
    const snapshot = await inspectTrafficSession(page);
    expect(snapshot.blockingDiagnostics.deadlockedVehicleIds).toEqual([]);
}

function assertNoConflictingConnectionOccupants(
    snapshot: E2ETrafficSessionSnapshot,
): void {
    const activeConnectionIds = new Set(
        snapshot.activeVehicles
            .filter((vehicle) => vehicle.path?.kind === 'connection')
            .map((vehicle) => vehicle.path?.id),
    );
    const occupiedConflicts = snapshot.conflictingConnectionPairs.filter(
        (conflict) =>
            activeConnectionIds.has(conflict.firstConnectionId) &&
            activeConnectionIds.has(conflict.secondConnectionId),
    );

    expect(occupiedConflicts).toEqual([]);
}

async function attachTrafficEvidence(
    page: Page,
    testInfo: TestInfo,
    name: string,
): Promise<void> {
    const snapshot = await inspectTrafficSession(page);
    await testInfo.attach(`${name}-snapshot`, {
        body: JSON.stringify(snapshot, null, 2),
        contentType: 'application/json',
    });
    await testInfo.attach(`${name}-screenshot`, {
        body: await page.screenshot(),
        contentType: 'image/png',
    });
}

async function stopSpawningAndDrainTraffic(
    page: Page,
    testInfo: TestInfo,
    name: string,
): Promise<void> {
    await page.getByRole('button', { name: 'Stop spawning' }).click();
    await expect
        .poll(
            async () => {
                const snapshot = await inspectTrafficSession(page);

                return (
                    snapshot.activeVehicles.length === 0 &&
                    snapshot.completedRouteCount ===
                        snapshot.spawnedVehicleIds.length &&
                    snapshot.blockingDiagnostics.deadlockedVehicleIds.length ===
                        0
                );
            },
            { timeout: 60_000, intervals: [100, 250, 500] },
        )
        .toBe(true);

    const snapshot = await inspectTrafficSession(page);
    expect(snapshot.activeVehicles).toEqual([]);
    expect(snapshot.completedRouteCount).toBe(
        snapshot.spawnedVehicleIds.length,
    );
    expect(snapshot.blockingDiagnostics.deadlockedVehicleIds).toEqual([]);
    await testInfo.attach(`${name}-snapshot`, {
        body: JSON.stringify(snapshot, null, 2),
        contentType: 'application/json',
    });
}

function getObservableTrafficState(
    snapshot: E2ETrafficSessionSnapshot,
): Pick<E2ETrafficSessionSnapshot, 'activeVehicles' | 'simulationTimeSeconds'> {
    return {
        activeVehicles: snapshot.activeVehicles,
        simulationTimeSeconds: snapshot.simulationTimeSeconds,
    };
}

function getLiveVehiclePositions(
    snapshot: E2ETrafficSessionSnapshot,
): readonly {
    readonly id: string;
    readonly path: E2ETrafficVehicle['path'];
    readonly position: E2ETrafficVehicle['position'];
}[] {
    return snapshot.activeVehicles
        .map(({ id, path, position }) => ({ id, path, position }))
        .sort((first, second) => first.id.localeCompare(second.id));
}
