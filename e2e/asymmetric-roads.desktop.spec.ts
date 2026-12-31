import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import {
    collectBrowserErrors,
    constructCurvedRoad,
    constructRoad,
    inspectRoadEditor,
    inspectRoadNetwork,
    inspectTrafficSession,
    openCleanEditor,
    readExportedNetwork,
    reverseAsymmetricOrientation,
    type RoadConstructionScreenshotPaths,
    selectRoadRemovalTool,
    selectConstructionShape,
    selectRoadTool,
    startAndObserveAutomaticTraffic,
    worldToCanvasPoint,
    type BrowserError,
} from './support/editor';

const ROAD_START: E2ERoadPoint = { x: -6, z: 0 };
const ROAD_END: E2ERoadPoint = { x: 6, z: 0 };

let browserErrors: BrowserError[] = [];

test.beforeEach(async ({ page }) => {
    browserErrors = collectBrowserErrors(page);
    await openCleanEditor(page);
});

test.afterEach(() => {
    expect(browserErrors).toEqual([]);
});

test('A01 constructs a 1+2 asymmetric road', async ({ page }, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await selectConstructionShape(page, 'Straight construction');
    await expect(page.getByText('Forward 1 · Backward 2')).toBeVisible();

    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-1-forward-2-backward',
        1,
    );

    const network = await readExportedNetwork(page);
    expect(network.segments).toHaveLength(1);
    expect(network.segments[0]?.profile).toBe(
        'asymmetric-1-forward-2-backward',
    );
});

test('A02 constructs a 2+1 asymmetric road', async ({ page }, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await reverseAsymmetricOrientation(page);
    await expect(page.getByText('Forward 2 · Backward 1')).toBeVisible();

    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-2-forward-1-backward',
        1,
    );

    const network = await readExportedNetwork(page);
    expect(network.segments).toHaveLength(1);
    expect(network.segments[0]?.profile).toBe(
        'asymmetric-2-forward-1-backward',
    );
});

test('A03 constructs a 2+3 asymmetric road', async ({ page }, testInfo) => {
    await selectRoadTool(page, 'Five-lane road 2+3');
    await expect(page.getByText('Forward 2 · Backward 3')).toBeVisible();

    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-2-forward-3-backward',
        1,
    );

    const network = await readExportedNetwork(page);
    expect(network.segments).toHaveLength(1);
    expect(network.segments[0]?.profile).toBe(
        'asymmetric-2-forward-3-backward',
    );
});

test('A04 reverses the five-lane tool and constructs 3+2', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Five-lane road 2+3');
    await expect(page.getByText('Forward 2 · Backward 3')).toBeVisible();
    await reverseAsymmetricOrientation(page);
    await expect(page.getByText('Forward 3 · Backward 2')).toBeVisible();
    await expect
        .poll(async () => (await inspectRoadEditor(page)).selectedRoadProfile)
        .toBe('asymmetric-3-forward-2-backward');

    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-3-forward-2-backward',
        1,
    );

    const network = await readExportedNetwork(page);
    expect(network.segments).toHaveLength(1);
    expect(network.segments[0]?.profile).toBe(
        'asymmetric-3-forward-2-backward',
    );
});

test('A18 constructs and edits asymmetric longitudinal markings', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    const screenshots: RoadConstructionScreenshotPaths = {
        committedPath:
            'docs/development/images/asymmetric-markings-A18-committed.png',
        previewPath:
            'docs/development/images/asymmetric-markings-A18-preview.png',
    };
    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-1-forward-2-backward',
        1,
        screenshots,
    );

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
    await page.getByRole('button', { name: 'Double solid line' }).click();
    const center = await worldToCanvasPoint(page, { x: 0, z: 0 });
    await page.mouse.move(center.x, center.y);
    await page.mouse.click(center.x, center.y);

    await expect
        .poll(async () => {
            const network = await readExportedNetwork(page);
            return network.markingConfiguration?.longitudinalMarkings ?? [];
        })
        .toEqual([
            expect.objectContaining({
                boundary: 'center',
                pattern: 'double-solid',
                role: 'opposing-direction-divider',
            }),
        ]);

    await page.getByRole('button', { name: 'Undo last road action' }).click();
    await expect
        .poll(async () => {
            const network = await readExportedNetwork(page);
            return network.markingConfiguration?.longitudinalMarkings ?? [];
        })
        .toHaveLength(0);

    await page.getByRole('button', { name: 'Redo last road action' }).click();
    await expect
        .poll(async () => {
            const network = await readExportedNetwork(page);
            return network.markingConfiguration?.longitudinalMarkings ?? [];
        })
        .toHaveLength(1);
});

test('A19 places and restores a pedestrian crossing on an asymmetric road', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-1-forward-2-backward',
        1,
    );
    const crosswalkTool = page.getByRole('button', {
        name: 'Crosswalk',
        exact: true,
    });
    if (!(await crosswalkTool.isVisible())) {
        await page
            .getByRole('button', { name: 'Markings', exact: true })
            .click();
    }
    await crosswalkTool.click();
    await page.getByRole('button', { name: 'Place crosswalk' }).click();
    const crossingPoint = await worldToCanvasPoint(page, { x: 0, z: 0 });
    await page.mouse.click(crossingPoint.x, crossingPoint.y);

    await expect
        .poll(async () => {
            const network = await readExportedNetwork(page);
            return network.markingConfiguration?.segmentCrosswalks ?? [];
        })
        .toHaveLength(1);
    await page.mouse.wheel(0, -500);
    await page.mouse.move(10, 700);
    await page.waitForTimeout(300);
    await page.screenshot({
        path: 'docs/development/images/asymmetric-signs-A19-crosswalk.png',
    });
    await page.getByRole('button', { name: 'Undo last road action' }).click();
    await expect
        .poll(async () => {
            const network = await readExportedNetwork(page);
            return network.markingConfiguration?.segmentCrosswalks ?? [];
        })
        .toHaveLength(0);
    await page.getByRole('button', { name: 'Redo last road action' }).click();
    await expect
        .poll(async () => {
            const network = await readExportedNetwork(page);
            return network.markingConfiguration?.segmentCrosswalks ?? [];
        })
        .toHaveLength(1);
});

test('A20 places STOP and YIELD controls on an asymmetric junction approach', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: -8, z: 0 },
        { x: 0, z: 0 },
        'asymmetric-1-forward-2-backward',
        1,
    );
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: 0 },
        { x: 0, z: 8 },
        'asymmetric-1-forward-2-backward',
        2,
    );
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: 0 },
        { x: 8, z: 0 },
        'asymmetric-1-forward-2-backward',
        3,
    );
    await page.getByRole('button', { name: 'Signs', exact: true }).click();
    const stopSignTool = page.getByRole('button', {
        name: 'STOP sign',
        exact: true,
    });
    await stopSignTool.click();
    await page.getByRole('button', { name: 'Place STOP sign' }).click();
    const approachPoint = await worldToCanvasPoint(page, { x: -2, z: 0 });
    await page.mouse.click(approachPoint.x, approachPoint.y);
    await expect
        .poll(async () => (await readExportedNetwork(page)).trafficSigns ?? [])
        .toEqual([expect.objectContaining({ type: 'stop' })]);
    await page.mouse.wheel(0, -500);
    await page.mouse.move(10, 700);
    await page.waitForTimeout(300);
    await page.screenshot({
        path: 'docs/development/images/asymmetric-signs-A20-stop.png',
    });

    await page.getByRole('button', { name: 'Place YIELD sign' }).click();
    await page.mouse.click(approachPoint.x, approachPoint.y);
    await expect
        .poll(async () => (await readExportedNetwork(page)).trafficSigns ?? [])
        .toEqual([expect.objectContaining({ type: 'yield' })]);
    await page.getByRole('button', { name: 'Undo last road action' }).click();
    await expect
        .poll(async () => (await readExportedNetwork(page)).trafficSigns ?? [])
        .toEqual([expect.objectContaining({ type: 'stop' })]);
    await page.getByRole('button', { name: 'Redo last road action' }).click();
    await expect
        .poll(async () => (await readExportedNetwork(page)).trafficSigns ?? [])
        .toEqual([expect.objectContaining({ type: 'yield' })]);
    await page.mouse.wheel(0, -500);
    await page.mouse.move(10, 700);
    await page.waitForTimeout(300);
    await page.screenshot({
        path: 'docs/development/images/asymmetric-signs-A20-yield.png',
    });
});

test('A21 edits lane-use movements on an asymmetric approach', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: -8, z: 0 },
        { x: 0, z: 0 },
        'asymmetric-1-forward-2-backward',
        1,
    );
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: 0 },
        { x: 0, z: 8 },
        'asymmetric-1-forward-2-backward',
        2,
    );
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: 0 },
        { x: 8, z: 0 },
        'asymmetric-1-forward-2-backward',
        3,
    );
    await page.getByRole('button', { name: 'Markings', exact: true }).click();
    await page.getByRole('button', { name: 'Lane-use arrows' }).click();
    const lanePoint = await worldToCanvasPoint(page, { x: 0.3, z: 2 });
    await page.mouse.click(lanePoint.x, lanePoint.y);
    await page.getByRole('button', { name: 'Show lane-use arrow' }).click();
    await expect
        .poll(
            async () =>
                (await readExportedNetwork(page)).markingConfiguration
                    ?.laneMovements ?? [],
        )
        .toHaveLength(1);
    await page.getByRole('button', { name: 'Undo last road action' }).click();
    await expect
        .poll(
            async () =>
                (await readExportedNetwork(page)).markingConfiguration
                    ?.laneMovements ?? [],
        )
        .toHaveLength(0);
    await page.getByRole('button', { name: 'Redo last road action' }).click();
    await expect
        .poll(
            async () =>
                (await readExportedNetwork(page)).markingConfiguration
                    ?.laneMovements ?? [],
        )
        .toHaveLength(1);
    await page.getByRole('button', { name: 'SLOW pavement word' }).click();
    await page
        .getByRole('button', { name: 'Place SLOW pavement word' })
        .click();
    const wordPoint = await worldToCanvasPoint(page, { x: -5, z: 0 });
    await page.mouse.click(wordPoint.x, wordPoint.y);
    await expect
        .poll(
            async () =>
                (await readExportedNetwork(page)).markingConfiguration
                    ?.pavementWords ?? [],
        )
        .toEqual([expect.objectContaining({ templateId: 'SLOW' })]);
    await page.mouse.wheel(0, -500);
    await page.mouse.move(10, 700);
    await page.waitForTimeout(300);
    await page.screenshot({
        path: 'docs/development/images/asymmetric-signs-A21-lane-use.png',
    });
});

test('A22 updates Lane Connector movements and restores them with Undo and Redo', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Four-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -8, z: 0 },
        { x: 8, z: 0 },
        'four-lane',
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
    const graphBefore = await inspectRoadNetwork(page);
    expect(graphBefore.candidateConnections.length).toBeGreaterThan(0);
    await startAndObserveAutomaticTraffic(page, testInfo);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const liveVehiclesBeforeEdit = getLiveTrafficPositions(
        await inspectTrafficSession(page),
    );
    expect(liveVehiclesBeforeEdit.length).toBeGreaterThan(0);

    await page.getByRole('button', { name: 'Junctions', exact: true }).click();
    const junction = await worldToCanvasPoint(page, { x: 0, z: 0 });
    await page.mouse.click(junction.x, junction.y);
    await page
        .getByRole('button', { name: 'Lane Connector', exact: true })
        .click();
    await expect(
        page.getByText('Select an incoming lane.', { exact: true }),
    ).toBeVisible();
    const incomingLane = await worldToCanvasPoint(page, { x: -0.75, z: 0 });
    await page.mouse.click(incomingLane.x, incomingLane.y);
    await expect(
        page.getByText('Select an outgoing lane to toggle its connection.', {
            exact: true,
        }),
    ).toBeVisible();
    const outgoingLane = await worldToCanvasPoint(page, { x: 0, z: 0.5 });
    await page.mouse.click(outgoingLane.x, outgoingLane.y);

    const edited = await readExportedNetwork(page);
    expect(edited.markingConfiguration?.laneMovements).toHaveLength(1);
    const graphEdited = await inspectRoadNetwork(page);
    expect(graphEdited.connections.length).toBeLessThan(
        graphBefore.connections.length,
    );
    await expect
        .poll(async () =>
            getLiveTrafficPositions(await inspectTrafficSession(page)),
        )
        .toEqual(liveVehiclesBeforeEdit);

    await page.getByRole('button', { name: 'Undo last road action' }).click();
    expect(
        (await readExportedNetwork(page)).markingConfiguration?.laneMovements ??
            [],
    ).toHaveLength(0);
    await expect
        .poll(async () =>
            getLiveTrafficPositions(await inspectTrafficSession(page)),
        )
        .toEqual(liveVehiclesBeforeEdit);
    await page.getByRole('button', { name: 'Redo last road action' }).click();
    expect(
        (await readExportedNetwork(page)).markingConfiguration?.laneMovements,
    ).toHaveLength(1);
    await expect
        .poll(async () =>
            getLiveTrafficPositions(await inspectTrafficSession(page)),
        )
        .toEqual(liveVehiclesBeforeEdit);
});

test('A11 Undo and Redo restore the road network', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-1-forward-2-backward',
        1,
    );

    await page.getByRole('button', { name: 'Undo last road action' }).click();
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(0);

    await page.getByRole('button', { name: 'Redo last road action' }).click();
    const network = await readExportedNetwork(page);
    expect(network.segments).toHaveLength(1);
    expect(network.segments[0]?.profile).toBe(
        'asymmetric-1-forward-2-backward',
    );
});

test('A12 exports and imports a road network through the UI', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        ROAD_START,
        ROAD_END,
        'asymmetric-1-forward-2-backward',
        1,
    );
    const exportedNetwork = await readExportedNetwork(page);

    await page.getByRole('button', { name: 'Import and export' }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export roads' }).click();
    const filePath: string = await (await downloadPromise).path();
    const file: unknown = JSON.parse(await readFile(filePath, 'utf8'));
    expect(file).toMatchObject({
        kind: 'road-network',
        network: exportedNetwork,
    });

    await page.getByLabel('Map file').setInputFiles(filePath);

    const importedNetwork = await readExportedNetwork(page);
    expect(importedNetwork.segments).toHaveLength(1);
    expect(importedNetwork.segments[0]?.profile).toBe(
        'asymmetric-1-forward-2-backward',
    );
    expect(importedNetwork).toEqual(exportedNetwork);
});

test('A13 joins an asymmetric road to a road of another width', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: -6, z: 0 },
        { x: 0, z: 0 },
        'asymmetric-1-forward-2-backward',
        1,
    );
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: 0 },
        { x: 6, z: 0 },
        'two-lane',
        2,
    );

    const network = await readExportedNetwork(page);
    expect(network.segments.map(({ profile }) => profile)).toEqual([
        'asymmetric-1-forward-2-backward',
        'two-lane',
    ]);
});

test('A32 installs traffic signals at a junction with a five-lane road', async ({
    page,
}, testInfo) => {
    test.setTimeout(120_000);
    await selectRoadTool(page, 'Five-lane road 2+3');
    await constructRoad(
        page,
        testInfo,
        { x: -8, z: 0 },
        { x: 8, z: 0 },
        'asymmetric-2-forward-3-backward',
        1,
    );
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: -8 },
        { x: 0, z: 8 },
        'two-lane',
        4,
    );
    await page.getByRole('button', { name: 'Junctions', exact: true }).click();
    const center = await worldToCanvasPoint(page, { x: 0, z: 0 });
    await page.mouse.click(center.x, center.y);
    await page
        .getByRole('button', { name: 'Traffic Lights', exact: true })
        .click();
    await page.getByRole('button', { name: 'Install traffic lights' }).click();

    const network = await readExportedNetwork(page);
    expect(network.trafficSignalControllers).toMatchObject([{ enabled: true }]);
    await startAndObserveAutomaticTraffic(page, testInfo);
    await testInfo.attach('signals', {
        body: await page.screenshot(),
        contentType: 'image/png',
    });
});

test('A31 upgrades one section of a road with Undo and Redo', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -10, z: 0 },
        { x: 10, z: 0 },
        'two-lane',
        1,
    );
    await selectRoadTool(page, 'Five-lane road 2+3');
    await page.getByRole('button', { name: 'Upgrade existing road' }).click();
    const point = await worldToCanvasPoint(page, { x: 0, z: 0 });
    await page.mouse.move(point.x, point.y);
    await page.mouse.click(point.x, point.y);

    const readProfiles = async () =>
        (await inspectRoadNetwork(page)).segments
            .map(({ profile }) => profile)
            .sort();
    const upgraded = [
        'asymmetric-2-forward-3-backward',
        'two-lane',
        'two-lane',
    ];
    await expect.poll(readProfiles).toEqual(upgraded);
    await page.getByRole('button', { name: 'Undo last road action' }).click();
    await expect.poll(readProfiles).toEqual(['two-lane']);
    await page.getByRole('button', { name: 'Redo last road action' }).click();
    await expect.poll(readProfiles).toEqual(upgraded);
});

test('A05 constructs curved three-lane and five-lane asymmetric roads', async ({
    page,
}, testInfo) => {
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

    const threeLaneNetwork = await inspectRoadNetwork(page);
    expect(threeLaneNetwork.segments).toHaveLength(1);
    expect(threeLaneNetwork.segments[0]?.controlPoint?.x).toBeCloseTo(0, 1);
    expect(threeLaneNetwork.segments[0]?.controlPoint?.z).toBeCloseTo(3, 1);

    await page.getByRole('button', { name: 'Undo last road action' }).click();
    await expect
        .poll(async () => (await inspectRoadNetwork(page)).segments.length)
        .toBe(0);

    await selectRoadTool(page, 'Five-lane road 2+3');
    await constructCurvedRoad(
        page,
        testInfo,
        { x: -6, z: 0 },
        { x: 0, z: 3 },
        { x: 6, z: 0 },
        'asymmetric-2-forward-3-backward',
    );

    const fiveLaneNetwork = await inspectRoadNetwork(page);
    expect(fiveLaneNetwork.segments).toHaveLength(1);
    expect(fiveLaneNetwork.segments[0]?.controlPoint?.x).toBeCloseTo(0, 1);
    expect(fiveLaneNetwork.segments[0]?.controlPoint?.z).toBeCloseTo(3, 1);
});

test('A06 continues an asymmetric road with a matching profile and pavement', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: -6, z: 0 },
        { x: 0, z: 0 },
        'asymmetric-1-forward-2-backward',
        1,
    );
    const existingNetwork = await inspectRoadNetwork(page);
    const existingSegment = existingNetwork.segments[0];
    expect(existingSegment).toBeDefined();

    await constructRoad(
        page,
        testInfo,
        { x: 0, z: 0 },
        { x: 6, z: 0 },
        'asymmetric-1-forward-2-backward',
        2,
    );

    const network = await inspectRoadNetwork(page);
    const continuedSegment = network.segments.find(
        (segment) => segment.id !== existingSegment?.id,
    );
    expect(continuedSegment?.profile).toBe('asymmetric-1-forward-2-backward');
    expect(continuedSegment?.startNodeId).toBe(existingSegment?.endNodeId);
    expect(
        network.connections.filter(
            (connection) => connection.nodeId === existingSegment?.endNodeId,
        ),
    ).toHaveLength(3);
    expect(network.lanes).toHaveLength(6);
});

test('A07 continues from the opposite endpoint without changing existing lane orientation', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: 0 },
        { x: 6, z: 0 },
        'asymmetric-1-forward-2-backward',
        1,
    );
    const originalNetwork = await inspectRoadNetwork(page);
    const originalSegment = originalNetwork.segments[0];
    expect(originalSegment).toBeDefined();

    await reverseAsymmetricOrientation(page);
    await expect(page.getByText('Forward 2 · Backward 1')).toBeVisible();
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: 0 },
        { x: -6, z: 0 },
        'asymmetric-2-forward-1-backward',
        2,
    );

    const network = await inspectRoadNetwork(page);
    await testInfo.attach('opposite-endpoint-network', {
        body: JSON.stringify(network, null, 2),
        contentType: 'application/json',
    });
    const continuedSegment = network.segments.find(
        (segment) => segment.id !== originalSegment?.id,
    );
    expect(continuedSegment?.profile).toBe('asymmetric-2-forward-1-backward');
    const sharedNodeId = [
        originalSegment?.startNodeId,
        originalSegment?.endNodeId,
    ].find(
        (nodeId) =>
            nodeId === continuedSegment?.startNodeId ||
            nodeId === continuedSegment?.endNodeId,
    );
    expect(sharedNodeId).toBe(originalSegment?.startNodeId);
    expect(
        network.segments.find((segment) => segment.id === originalSegment?.id),
    ).toEqual(originalSegment);

    const connectionsAtJunction = network.connections.filter(
        (connection) => connection.nodeId === sharedNodeId,
    );
    const eastboundConnection = connectionsAtJunction.find((connection) => {
        const sourceLane = network.lanes.find(
            (lane) => lane.id === connection.sourceLaneId,
        );
        const targetLane = network.lanes.find(
            (lane) => lane.id === connection.targetLaneId,
        );

        return (
            sourceLane?.segmentId === continuedSegment?.id &&
            targetLane?.segmentId === originalSegment?.id &&
            sourceLane?.direction === 'backward' &&
            targetLane?.direction === 'forward'
        );
    });
    const westboundConnections = connectionsAtJunction.filter((connection) => {
        const sourceLane = network.lanes.find(
            (lane) => lane.id === connection.sourceLaneId,
        );
        const targetLane = network.lanes.find(
            (lane) => lane.id === connection.targetLaneId,
        );

        return (
            sourceLane?.segmentId === originalSegment?.id &&
            targetLane?.segmentId === continuedSegment?.id &&
            sourceLane?.direction === 'backward' &&
            targetLane?.direction === 'forward'
        );
    });
    expect(eastboundConnection).toBeDefined();
    expect(westboundConnections).toHaveLength(2);
});

test('A08 builds a mixed-profile T-junction with connected lanes', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -6, z: 0 },
        { x: 6, z: 0 },
        'two-lane',
        1,
    );

    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: -6 },
        { x: 0, z: 0 },
        'asymmetric-1-forward-2-backward',
        3,
    );

    const network = await inspectRoadNetwork(page);
    await testInfo.attach('mixed-t-junction-network', {
        body: JSON.stringify(network, null, 2),
        contentType: 'application/json',
    });
    const junction = findNodeNear(network, { x: 0, z: 0 });
    expect(junction).toBeDefined();
    expect(
        network.segments.filter(
            (segment) =>
                segment.startNodeId === junction?.id ||
                segment.endNodeId === junction?.id,
        ),
    ).toHaveLength(3);
    const junctionConnections = network.connections.filter(
        (connection) => connection.nodeId === junction?.id,
    );
    const junctionCandidateConnections = network.candidateConnections.filter(
        (connection) => connection.nodeId === junction?.id,
    );
    const junctionConnectionIds = new Set(
        junctionConnections.map((connection) => connection.id),
    );
    expect(junctionConnections.length).toBeGreaterThan(0);
    expect(junctionCandidateConnections.length).toBeGreaterThan(0);
    expect(
        network.trajectoryIssues.filter((issue) =>
            junctionConnectionIds.has(issue.connectionId),
        ),
    ).toEqual([]);
    expect(network.unavailableMovementConfigurationOwnerKeys).toEqual([]);
    expect(network.unavailableExplicitConnectionKeys).toEqual([]);
});

test('A09 builds a mixed-profile four-way intersection without rejected routes', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Three-lane road 1+2');
    await constructRoad(
        page,
        testInfo,
        { x: -6, z: 0 },
        { x: 6, z: 0 },
        'asymmetric-1-forward-2-backward',
        1,
    );

    await selectRoadTool(page, 'Four-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: -6 },
        { x: 0, z: 6 },
        'four-lane',
        4,
    );

    const network = await inspectRoadNetwork(page);
    await testInfo.attach('mixed-four-way-network', {
        body: JSON.stringify(network, null, 2),
        contentType: 'application/json',
    });
    const junction = findNodeNear(network, { x: 0, z: 0 });
    expect(junction).toBeDefined();
    const incidentSegments = network.segments.filter(
        (segment) =>
            segment.startNodeId === junction?.id ||
            segment.endNodeId === junction?.id,
    );
    expect(incidentSegments).toHaveLength(4);
    expect(incidentSegments.map((segment) => segment.profile).sort()).toEqual([
        'asymmetric-1-forward-2-backward',
        'asymmetric-1-forward-2-backward',
        'four-lane',
        'four-lane',
    ]);

    const junctionConnections = network.connections.filter(
        (connection) => connection.nodeId === junction?.id,
    );
    const junctionCandidateConnections = network.candidateConnections.filter(
        (connection) => connection.nodeId === junction?.id,
    );
    const junctionConnectionIds = new Set(
        junctionConnections.map((connection) => connection.id),
    );
    expect(junctionConnections.length).toBeGreaterThan(0);
    expect(junctionCandidateConnections.length).toBeGreaterThan(0);
    expect(
        network.trajectoryIssues.filter((issue) =>
            junctionConnectionIds.has(issue.connectionId),
        ),
    ).toEqual([]);
    expect(network.unavailableMovementConfigurationOwnerKeys).toEqual([]);
    expect(network.unavailableExplicitConnectionKeys).toEqual([]);
});

test('A14 removes an asymmetric section with Undo and Redo and joins the remaining roads', async ({
    page,
}, testInfo) => {
    await selectRoadTool(page, 'Five-lane road 2+3');
    await constructRoad(
        page,
        testInfo,
        { x: -5, z: 0 },
        { x: 5, z: 0 },
        'asymmetric-2-forward-3-backward',
        1,
    );

    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: -5 },
        { x: 0, z: 5 },
        'two-lane',
        4,
    );

    await selectRoadRemovalTool(page);
    const removablePoint = await worldToCanvasPoint(page, { x: 5, z: 0 });
    await page.mouse.click(removablePoint.x, removablePoint.y);
    await expect
        .poll(async () => (await inspectRoadNetwork(page)).segments.length)
        .toBe(3);

    await page.getByRole('button', { name: 'Undo last road action' }).click();
    await expect
        .poll(async () => (await inspectRoadNetwork(page)).segments.length)
        .toBe(4);
    await page.getByRole('button', { name: 'Redo last road action' }).click();
    await expect
        .poll(async () => (await inspectRoadNetwork(page)).segments.length)
        .toBe(3);

    await selectRoadTool(page, 'Five-lane road 2+3');
    await reverseAsymmetricOrientation(page);
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: 0 },
        { x: 5, z: 0 },
        'asymmetric-3-forward-2-backward',
        4,
    );

    await selectRoadRemovalTool(page);
    const firstBranchPoint = await worldToCanvasPoint(page, { x: 0, z: 5 });
    await page.mouse.click(firstBranchPoint.x, firstBranchPoint.y);
    await expect
        .poll(async () => (await inspectRoadNetwork(page)).segments.length)
        .toBe(3);
    await page.getByRole('button', { name: 'Undo last road action' }).click();
    await expect
        .poll(async () => (await inspectRoadNetwork(page)).segments.length)
        .toBe(4);
    await page.getByRole('button', { name: 'Redo last road action' }).click();
    await expect
        .poll(async () => (await inspectRoadNetwork(page)).segments.length)
        .toBe(3);

    const branchPoint = await worldToCanvasPoint(page, { x: 0, z: -5 });
    await page.mouse.click(branchPoint.x, branchPoint.y);
    await expect
        .poll(async () =>
            (await inspectRoadNetwork(page)).segments
                .map(({ profile }) => profile)
                .sort(),
        )
        .toEqual([
            'asymmetric-2-forward-3-backward',
            'asymmetric-3-forward-2-backward',
        ]);
});

test('A17 constructs standard two-lane, four-lane and one-way roads', async ({
    page,
}, testInfo) => {
    const standardRoads: readonly {
        readonly tool: 'Two-lane road' | 'Four-lane road' | 'One-lane road';
        readonly profile:
            'two-lane' | 'four-lane' | 'one-way-one-lane' | 'one-way-two-lane';
        readonly isOneWayTwoLane?: boolean;
    }[] = [
        { tool: 'Two-lane road', profile: 'two-lane' },
        { tool: 'Four-lane road', profile: 'four-lane' },
        { tool: 'One-lane road', profile: 'one-way-one-lane' },
        {
            tool: 'Two-lane road',
            profile: 'one-way-two-lane',
            isOneWayTwoLane: true,
        },
    ];

    for (const [index, road] of standardRoads.entries()) {
        await selectRoadTool(page, road.tool);
        if (road.isOneWayTwoLane === true) {
            const selectedProfile = (await inspectRoadEditor(page))
                .selectedRoadProfile;

            if (selectedProfile === 'two-lane') {
                await page
                    .getByRole('button', { name: 'One-way road' })
                    .click();
            }
        }

        await expect
            .poll(
                async () => (await inspectRoadEditor(page)).selectedRoadProfile,
            )
            .toBe(road.profile);
        await constructRoad(
            page,
            testInfo,
            { x: -6, z: 0 },
            { x: 6, z: 0 },
            road.profile,
            1,
        );
        expect((await inspectRoadNetwork(page)).segments[0]?.profile).toBe(
            road.profile,
        );

        if (index < standardRoads.length - 1) {
            await page
                .getByRole('button', { name: 'Undo last road action' })
                .click();
            await expect
                .poll(
                    async () =>
                        (await inspectRoadNetwork(page)).segments.length,
                )
                .toBe(0);
        }
    }
});

function findNodeNear(
    network: E2ERoadNetworkSnapshot,
    point: E2ERoadPoint,
): E2ERoadNetworkSnapshot['nodes'][number] | undefined {
    return network.nodes.find(
        (node) =>
            Math.hypot(node.point.x - point.x, node.point.z - point.z) <= 0.5,
    );
}

function getLiveTrafficPositions(
    snapshot: E2ETrafficSessionSnapshot,
): readonly {
    readonly id: string;
    readonly position: E2ETrafficVehicle['position'];
}[] {
    return snapshot.activeVehicles
        .map(({ id, position }) => ({ id, position }))
        .sort((first, second) => first.id.localeCompare(second.id));
}
