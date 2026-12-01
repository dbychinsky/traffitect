import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/roads/network';
import {
    createRoadRenderLayout,
    type RoadRenderLayout,
} from '#/roads/roadGeometry';
import {
    ACUTE_T_JUNCTION_NETWORK,
    CLOSE_ANGLE_DOUBLE_SIDE_JUNCTION_NETWORK,
    MIXED_WIDTH_T_JUNCTION_NETWORK,
    PERPENDICULAR_T_JUNCTION_NETWORK,
    SHALLOW_Y_JUNCTION_NETWORK,
    SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK,
} from '#/roads/junctionRounding.fixture';
import {
    buildRoadMarkings,
    type RoadMarking,
    type StopLineRoadMarking,
    type YieldLineRoadMarking,
} from '#/roads/markings/roadMarkings';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    createTrafficSignPlacements,
    type TrafficSignPlacement,
} from '#/traffic/signs/trafficSignPlacement';
import type { TrafficSign } from '#/roads/trafficSigns';

describe('traffic-control road markings', () => {
    it('generates exactly one STOP line for one controlled approach', () => {
        const result = createControlledMarkings(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            'main-west',
            'junction',
            'stop',
        );
        const stopLines: readonly StopLineRoadMarking[] = findStopLines(
            result.markings,
        );

        expect(stopLines).toHaveLength(1);
        expect(stopLines[0]?.parent).toEqual({
            id: result.sign.id,
            type: 'approach',
        });
        expect(stopLines[0]?.path.points).toHaveLength(2);
    });

    it('generates a row of white YIELD triangles', () => {
        const result = createControlledMarkings(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            'side-north',
            'junction',
            'yield',
        );
        const yieldLines: readonly YieldLineRoadMarking[] = findYieldLines(
            result.markings,
        );

        expect(yieldLines).toHaveLength(1);
        expect(yieldLines[0]?.color).toBe('white');
        expect(yieldLines[0]?.triangles.length).toBeGreaterThan(0);
    });

    it('does not mix STOP and YIELD geometry', () => {
        const stopResult = createControlledMarkings(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            'main-west',
            'junction',
            'stop',
        );
        const yieldResult = createControlledMarkings(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            'side-north',
            'junction',
            'yield',
        );

        expect(findYieldLines(stopResult.markings)).toHaveLength(0);
        expect(findStopLines(yieldResult.markings)).toHaveLength(0);
    });

    it('does not generate transverse control markings without signs', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            PERPENDICULAR_T_JUNCTION_NETWORK,
        );
        const markings: readonly RoadMarking[] = buildRoadMarkings(layout, {
            laneGraph: buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK),
            trafficSigns: [],
        }).markings;

        expect(
            markings.filter(
                (marking) =>
                    marking.kind === 'stop-line' ||
                    marking.kind === 'yield-line',
            ),
        ).toHaveLength(0);
    });

    it('updates the marking when a sign is replaced or removed', () => {
        const network: RoadNetwork = PERPENDICULAR_T_JUNCTION_NETWORK;
        const laneGraph: LaneGraph = buildLaneGraph(network);
        const placement: TrafficSignPlacement = getPlacement(
            network,
            laneGraph,
            'main-west',
            'junction',
        );
        const stopSign: TrafficSign = createSign(placement, 'stop');
        const yieldSign: TrafficSign = createSign(placement, 'yield');
        const layout: RoadRenderLayout = createRoadRenderLayout(network);

        const stopMarkings = buildRoadMarkings(layout, {
            laneGraph,
            trafficSigns: [stopSign],
        }).markings;
        const yieldMarkings = buildRoadMarkings(layout, {
            laneGraph,
            trafficSigns: [yieldSign],
        }).markings;
        const removedMarkings = buildRoadMarkings(layout, {
            laneGraph,
            trafficSigns: [],
        }).markings;

        expect(findStopLines(stopMarkings)).toHaveLength(1);
        expect(findYieldLines(stopMarkings)).toHaveLength(0);
        expect(findStopLines(yieldMarkings)).toHaveLength(0);
        expect(findYieldLines(yieldMarkings)).toHaveLength(1);
        expect(
            removedMarkings.filter(
                (marking) =>
                    marking.kind === 'stop-line' ||
                    marking.kind === 'yield-line',
            ),
        ).toHaveLength(0);
    });

    it.each([
        [
            'perpendicular T',
            PERPENDICULAR_T_JUNCTION_NETWORK,
            'main-west',
            'junction',
        ],
        ['acute T', ACUTE_T_JUNCTION_NETWORK, 'side-north-east', 'junction'],
        ['shallow Y', SHALLOW_Y_JUNCTION_NETWORK, 'north-east-arm', 'junction'],
        [
            'mixed width',
            MIXED_WIDTH_T_JUNCTION_NETWORK,
            'main-west',
            'junction',
        ],
        [
            'narrow one-way',
            createNarrowOneWayNetwork(),
            'narrow-approach',
            'junction',
        ],
    ] as const)(
        'keeps %s control markings inside the incoming pavement',
        (_, network, segmentId, nodeId) => {
            const result = createControlledMarkings(
                network,
                segmentId,
                nodeId,
                'stop',
            );
            const stopLine: StopLineRoadLine = findStopLines(
                result.markings,
            )[0]!;
            const laneGraph: LaneGraph = buildLaneGraph(network);
            const incomingLanes = laneGraph.lanes.filter(
                (lane) =>
                    lane.segmentId === segmentId && lane.endNodeId === nodeId,
            );

            expect(incomingLanes.length).toBeGreaterThan(0);
            expect(
                stopLine.path.points.every((point) =>
                    incomingLanes.some((lane) =>
                        isPointWithinLane(point, lane.centerline, lane.width),
                    ),
                ),
            ).toBe(true);
        },
    );

    it('keeps a four-lane STOP line limited to the controlled direction', () => {
        const result = createControlledMarkings(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            'main-west',
            'junction',
            'stop',
        );
        const stopLine: StopLineRoadLine = findStopLines(result.markings)[0]!;
        const laneGraph: LaneGraph = buildLaneGraph(
            PERPENDICULAR_T_JUNCTION_NETWORK,
        );
        const incomingLanes = laneGraph.lanes.filter(
            (lane) =>
                lane.segmentId === 'main-west' && lane.endNodeId === 'junction',
        );

        expect(incomingLanes).toHaveLength(2);
        expect(
            stopLine.path.points.every((point) =>
                incomingLanes.some((lane) =>
                    isPointWithinLane(point, lane.centerline, lane.width),
                ),
            ),
        ).toBe(true);
    });

    it('orients control markings for a reversed incoming approach', () => {
        const network: RoadNetwork = createReversedApproachNetwork();
        const result = createControlledMarkings(
            network,
            'reversed',
            'junction',
            'stop',
        );
        const stopLine: StopLineRoadLine = findStopLines(result.markings)[0]!;

        expect(stopLine.path.points[0]?.x).not.toBe(stopLine.path.points[1]?.x);
        expect(stopLine.path.endDistance).toBeGreaterThan(0);
    });

    it.each([
        [
            'curved approach',
            createCurvedApproachNetwork(),
            'curved-approach',
            'junction',
        ],
        [
            'closely spaced junctions',
            CLOSE_ANGLE_DOUBLE_SIDE_JUNCTION_NETWORK,
            'west-arm',
            'junction',
        ],
        [
            'short road section',
            SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK,
            'short-main',
            'east-junction',
        ],
    ] as const)(
        'generates finite deterministic geometry for %s',
        (_, network, segmentId, nodeId) => {
            const result = createControlledMarkings(
                network,
                segmentId,
                nodeId,
                'yield',
            );
            const markings: readonly RoadMarking[] = result.markings.filter(
                (marking) =>
                    marking.kind === 'stop-line' ||
                    marking.kind === 'yield-line',
            );

            expect(markings.length).toBeLessThanOrEqual(1);
            expect(
                markings.every((marking) =>
                    marking.kind === 'yield-line'
                        ? marking.triangles.every((triangle) =>
                              [
                                  triangle.tip,
                                  triangle.leftBase,
                                  triangle.rightBase,
                              ].every(
                                  (point) =>
                                      Number.isFinite(point.x) &&
                                      Number.isFinite(point.z),
                              ),
                          )
                        : true,
                ),
            ).toBe(true);
        },
    );
});

type StopLineRoadLine = StopLineRoadMarking;

function createControlledMarkings(
    network: RoadNetwork,
    segmentId: string,
    nodeId: string,
    type: TrafficSign['type'],
): { readonly markings: readonly RoadMarking[]; readonly sign: TrafficSign } {
    const laneGraph: LaneGraph = buildLaneGraph(network);
    const placement: TrafficSignPlacement = getPlacement(
        network,
        laneGraph,
        segmentId,
        nodeId,
    );
    const sign: TrafficSign = createSign(placement, type);
    const layout: RoadRenderLayout = createRoadRenderLayout(network);

    return {
        markings: buildRoadMarkings(layout, {
            laneGraph,
            trafficSigns: [sign],
        }).markings,
        sign,
    };
}

function getPlacement(
    network: RoadNetwork,
    laneGraph: LaneGraph,
    segmentId: string,
    nodeId: string,
): TrafficSignPlacement {
    const placement: TrafficSignPlacement | undefined =
        createTrafficSignPlacements(network, laneGraph).find(
            (candidate) =>
                candidate.segmentId === segmentId &&
                candidate.nodeId === nodeId,
        );

    if (placement === undefined) {
        throw new Error(`No placement for ${segmentId} at ${nodeId}.`);
    }

    return placement;
}

function createSign(
    placement: TrafficSignPlacement,
    type: TrafficSign['type'],
): TrafficSign {
    return {
        ...placement,
        id: `traffic-sign:${placement.nodeId}:${placement.segmentId}`,
        type,
    };
}

function findStopLines(
    markings: readonly RoadMarking[],
): readonly StopLineRoadMarking[] {
    return markings.filter(
        (marking): marking is StopLineRoadMarking =>
            marking.kind === 'stop-line',
    );
}

function findYieldLines(
    markings: readonly RoadMarking[],
): readonly YieldLineRoadMarking[] {
    return markings.filter(
        (marking): marking is YieldLineRoadMarking =>
            marking.kind === 'yield-line',
    );
}

function isPointWithinLane(
    point: { readonly x: number; readonly z: number },
    centerline: readonly { readonly x: number; readonly z: number }[],
    laneWidth: number,
): boolean {
    for (let index: number = 1; index < centerline.length; index += 1) {
        const start = centerline[index - 1]!;
        const end = centerline[index]!;
        const directionX: number = end.x - start.x;
        const directionZ: number = end.z - start.z;
        const lengthSquared: number =
            directionX * directionX + directionZ * directionZ;
        const progress: number =
            lengthSquared === 0
                ? 0
                : Math.max(
                      0,
                      Math.min(
                          1,
                          ((point.x - start.x) * directionX +
                              (point.z - start.z) * directionZ) /
                              lengthSquared,
                      ),
                  );
        const nearest = {
            x: start.x + directionX * progress,
            z: start.z + directionZ * progress,
        };

        if (
            Math.hypot(point.x - nearest.x, point.z - nearest.z) <=
            laneWidth / 2 + 0.001
        ) {
            return true;
        }
    }

    return false;
}

function createReversedApproachNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'junction', point: { x: 0, z: 0 } },
            { id: 'outer', point: { x: 0, z: -8 } },
            { id: 'side', point: { x: 8, z: 0 } },
        ],
        segments: [
            {
                endNodeId: 'junction',
                id: 'reversed',
                profile: 'one-way-one-lane',
                startNodeId: 'outer',
            },
            {
                endNodeId: 'side',
                id: 'side-road',
                profile: 'one-way-one-lane',
                startNodeId: 'junction',
            },
        ],
    };
}

function createNarrowOneWayNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'outer', point: { x: -8, z: 0 } },
            { id: 'junction', point: { x: 0, z: 0 } },
            { id: 'side', point: { x: 0, z: 8 } },
        ],
        segments: [
            {
                endNodeId: 'junction',
                id: 'narrow-approach',
                profile: 'one-way-one-lane',
                startNodeId: 'outer',
            },
            {
                endNodeId: 'side',
                id: 'side-road',
                profile: 'one-way-one-lane',
                startNodeId: 'junction',
            },
        ],
    };
}

function createCurvedApproachNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'outer', point: { x: -8, z: -5 } },
            { id: 'junction', point: { x: 0, z: 0 } },
            { id: 'side', point: { x: 7, z: 0 } },
        ],
        segments: [
            {
                controlPoint: { x: -6, z: 2 },
                endNodeId: 'junction',
                id: 'curved-approach',
                profile: 'two-lane',
                startNodeId: 'outer',
            },
            {
                endNodeId: 'side',
                id: 'side-road',
                profile: 'two-lane',
                startNodeId: 'junction',
            },
        ],
    };
}
