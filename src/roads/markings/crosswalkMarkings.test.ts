import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/roads/network';
import {
    ACUTE_T_JUNCTION_NETWORK,
    CLOSE_ANGLE_CURVED_SIDE_JUNCTION_NETWORK,
    MIXED_WIDTH_T_JUNCTION_NETWORK,
    PERPENDICULAR_T_JUNCTION_NETWORK,
    SHALLOW_Y_JUNCTION_NETWORK,
    SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK,
} from '#/roads/junctionRounding.fixture';
import {
    buildRoadCrosswalks,
    createCrosswalkStripeMarkings,
    type CrosswalkStripeMarking,
    type RoadCrosswalk,
} from '#/roads/markings/crosswalkMarkings';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    createTrafficSignPlacements,
    createTrafficSignApproachAnchor,
    type TrafficSignPlacement,
} from '#/traffic/signs/trafficSignPlacement';
import type { TrafficSign } from '#/roads/trafficSigns';

describe('automatic crosswalk markings', () => {
    it('does not generate a crosswalk on a straight section without a junction', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'west', point: { x: -8, z: 0 } },
                { id: 'east', point: { x: 8, z: 0 } },
            ],
            segments: [
                {
                    endNodeId: 'east',
                    id: 'straight',
                    profile: 'two-lane',
                    startNodeId: 'west',
                },
            ],
        };

        expect(buildCrosswalks(network)).toHaveLength(0);
    });

    it.each([
        ['perpendicular T', PERPENDICULAR_T_JUNCTION_NETWORK, 3],
        ['acute T', ACUTE_T_JUNCTION_NETWORK, 3],
        ['shallow Y', SHALLOW_Y_JUNCTION_NETWORK, 3],
    ] as const)(
        'generates one crosswalk per incoming %s approach',
        (_, network, count) => {
            const crosswalks: readonly RoadCrosswalk[] =
                buildCrosswalks(network);

            expect(crosswalks).toHaveLength(count);
            expect(
                new Set(crosswalks.map((crosswalk) => crosswalk.id)).size,
            ).toBe(count);
        },
    );

    it('generates four connected crossings for an X junction', () => {
        const crosswalks: readonly RoadCrosswalk[] = buildCrosswalks(
            createXJunctionNetwork(),
        );

        expect(crosswalks).toHaveLength(4);
        expect(
            createCrosswalkStripeMarkings(
                crosswalks,
                DEFAULT_ROAD_MARKING_STANDARD,
            ).length,
        ).toBeGreaterThan(4);
    });

    it('keeps mixed-width crosswalks on their own road approach', () => {
        const sideCrosswalk: RoadCrosswalk = buildCrosswalks(
            MIXED_WIDTH_T_JUNCTION_NETWORK,
        ).find((crosswalk) => crosswalk.approach.segmentId === 'one-way-side')!;

        expect(
            sideCrosswalk.roadEdgeOffsets[1] - sideCrosswalk.roadEdgeOffsets[0],
        ).toBeCloseTo(0.625);
    });

    it('supports one-way approaches in both travel directions', () => {
        const crosswalks: readonly RoadCrosswalk[] = buildCrosswalks(
            createOneWayTNetwork(),
        );

        expect(
            crosswalks.map((crosswalk) => crosswalk.approach.segmentId),
        ).toEqual(['incoming-north', 'incoming-west', 'outgoing-east']);
    });

    it('supports a curved junction approach and keeps the geometry finite', () => {
        const crosswalks: readonly RoadCrosswalk[] = buildCrosswalks(
            CLOSE_ANGLE_CURVED_SIDE_JUNCTION_NETWORK,
        );
        const stripes: readonly CrosswalkStripeMarking[] =
            createCrosswalkStripeMarkings(
                crosswalks,
                DEFAULT_ROAD_MARKING_STANDARD,
            );

        expect(crosswalks.length).toBeGreaterThan(0);
        expect(
            [
                ...crosswalks.flatMap((crosswalk) => crosswalk.crossingPolygon),
                ...stripes.flatMap((stripe) => stripe.corners),
            ].every(isFinitePoint),
        ).toBe(true);
        expect(stripes.every(hasNonDegenerateArea)).toBe(true);
    });

    it('supports crosswalks at both sides of a short section without overlap', () => {
        const crosswalks: readonly RoadCrosswalk[] = buildCrosswalks(
            SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK,
        );

        expect(crosswalks.length).toBeGreaterThan(2);
        expect(crosswalks.every(hasValidCrossingArea)).toBe(true);
        expect(crosswalks).toHaveLength(
            new Set(crosswalks.map((crosswalk) => crosswalk.id)).size,
        );
    });

    it('spans both directions of a two-lane road and connects sidewalk edges', () => {
        const crosswalk: RoadCrosswalk = buildCrosswalks(
            PERPENDICULAR_T_JUNCTION_NETWORK,
        ).find((candidate) => candidate.approach.segmentId === 'side-north')!;

        expect(
            crosswalk.roadEdgeOffsets[1] - crosswalk.roadEdgeOffsets[0],
        ).toBeCloseTo(1.25);
        expect(crosswalk.sidewalkConnections).not.toBeNull();
        expect(crosswalk.crossingDirection.x).not.toBe(
            crosswalk.travelDirection.x,
        );
    });

    it.each(['curb', 'none'] as const)(
        'does not assume a pedestrian edge for %s roadside treatment',
        (roadsideTreatment) => {
            expect(
                buildCrosswalks(
                    PERPENDICULAR_T_JUNCTION_NETWORK,
                    roadsideTreatment,
                ),
            ).toHaveLength(0);
        },
    );

    it('keeps semantic identities stable when segment construction order changes', () => {
        const reversedNetwork: RoadNetwork = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            segments: [...PERPENDICULAR_T_JUNCTION_NETWORK.segments].reverse(),
        };

        expect(
            buildCrosswalks(PERPENDICULAR_T_JUNCTION_NETWORK).map(
                (crosswalk) => crosswalk.id,
            ),
        ).toEqual(
            buildCrosswalks(reversedNetwork).map((crosswalk) => crosswalk.id),
        );
    });

    it('rebuilds without orphaned crosswalks after a junction road is removed', () => {
        const networkWithoutSideRoad: RoadNetwork = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            segments: PERPENDICULAR_T_JUNCTION_NETWORK.segments.filter(
                (segment) => segment.id !== 'side-north',
            ),
        };

        expect(
            buildCrosswalks(networkWithoutSideRoad).every(
                (crosswalk) => crosswalk.approach.segmentId !== 'side-north',
            ),
        ).toBe(true);
    });

    it('rebuilds the same semantic layout after junction reconstruction', () => {
        const network: RoadNetwork = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            segments: [...PERPENDICULAR_T_JUNCTION_NETWORK.segments],
        };

        expect(buildCrosswalks(network)).toEqual(
            buildCrosswalks(PERPENDICULAR_T_JUNCTION_NETWORK),
        );
    });

    it('preserves crosswalks when STOP or YIELD is added or removed', () => {
        const network: RoadNetwork = PERPENDICULAR_T_JUNCTION_NETWORK;
        const laneGraph = buildLaneGraph(network);
        const placement: TrafficSignPlacement = createTrafficSignPlacements(
            network,
            laneGraph,
        )[0]!;
        const signs: readonly TrafficSign[] = [
            createSign(placement, 'stop'),
            createSign(placement, 'yield'),
        ];
        const withoutSigns: readonly RoadCrosswalk[] = buildCrosswalks(network);
        const withStop: readonly RoadCrosswalk[] = buildCrosswalks(
            network,
            'sidewalk',
            [signs[0]!],
        );
        const withYield: readonly RoadCrosswalk[] = buildCrosswalks(
            network,
            'sidewalk',
            [signs[1]!],
        );

        expect(withStop.map((crosswalk) => crosswalk.id)).toEqual(
            withoutSigns.map((crosswalk) => crosswalk.id),
        );
        expect(withYield.map((crosswalk) => crosswalk.id)).toEqual(
            withoutSigns.map((crosswalk) => crosswalk.id),
        );
    });

    it.each(['stop', 'yield'] as const)(
        'keeps the crosswalk before the %s control marking',
        (type) => {
            const network: RoadNetwork = PERPENDICULAR_T_JUNCTION_NETWORK;
            const laneGraph = buildLaneGraph(network);
            const placement: TrafficSignPlacement = createTrafficSignPlacements(
                network,
                laneGraph,
            ).find(
                (candidate) =>
                    candidate.segmentId === 'main-west' &&
                    candidate.nodeId === 'junction',
            )!;
            const sign: TrafficSign = createSign(placement, type);
            const crosswalk: RoadCrosswalk = buildRoadCrosswalks(
                createRoadRenderLayout(network),
                laneGraph,
                {
                    roadsideTreatment: 'sidewalk',
                    standard: DEFAULT_ROAD_MARKING_STANDARD,
                    trafficSigns: [sign],
                },
            ).find(
                (candidate) => candidate.approach.segmentId === 'main-west',
            )!;
            const anchor = createTrafficSignApproachAnchor(laneGraph, sign)!;
            const nearestControlDistance: number =
                Math.min(
                    ...anchor.lanes.map((lane) => lane.distanceFromLaneEnd),
                ) -
                (type === 'yield'
                    ? DEFAULT_ROAD_MARKING_STANDARD.trafficControl
                          .yieldTriangleHeight / 2
                    : 0);

            expect(crosswalk.nearEdgeDistance).toBeLessThan(
                nearestControlDistance,
            );
            expect(crosswalk.farEdgeDistance).toBeGreaterThan(0);
        },
    );
});

function buildCrosswalks(
    network: RoadNetwork,
    roadsideTreatment: 'none' | 'curb' | 'sidewalk' = 'sidewalk',
    trafficSigns: readonly TrafficSign[] = [],
): readonly RoadCrosswalk[] {
    const layout = createRoadRenderLayout(network);

    return buildRoadCrosswalks(layout, buildLaneGraph(network), {
        roadsideTreatment,
        standard: DEFAULT_ROAD_MARKING_STANDARD,
        trafficSigns,
    });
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

function hasValidCrossingArea(crosswalk: RoadCrosswalk): boolean {
    return (
        crosswalk.nearEdgeDistance > crosswalk.farEdgeDistance &&
        crosswalk.roadEdgeOffsets[1] > crosswalk.roadEdgeOffsets[0]
    );
}

function hasNonDegenerateArea(stripe: CrosswalkStripeMarking): boolean {
    const [first, second, third] = stripe.corners;
    return (
        Math.abs(
            (second.x - first.x) * (third.z - first.z) -
                (second.z - first.z) * (third.x - first.x),
        ) > 0.000001
    );
}

function isFinitePoint(point: {
    readonly x: number;
    readonly z: number;
}): boolean {
    return Number.isFinite(point.x) && Number.isFinite(point.z);
}

function createXJunctionNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'junction', point: { x: 0, z: 0 } },
            { id: 'north', point: { x: 0, z: 12 } },
            { id: 'east', point: { x: 12, z: 0 } },
            { id: 'south', point: { x: 0, z: -12 } },
            { id: 'west', point: { x: -12, z: 0 } },
        ],
        segments: [
            {
                endNodeId: 'north',
                id: 'north-arm',
                profile: 'two-lane',
                startNodeId: 'junction',
            },
            {
                endNodeId: 'east',
                id: 'east-arm',
                profile: 'two-lane',
                startNodeId: 'junction',
            },
            {
                endNodeId: 'south',
                id: 'south-arm',
                profile: 'two-lane',
                startNodeId: 'junction',
            },
            {
                endNodeId: 'west',
                id: 'west-arm',
                profile: 'two-lane',
                startNodeId: 'junction',
            },
        ],
    };
}

function createOneWayTNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'junction', point: { x: 0, z: 0 } },
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
        ],
        segments: [
            {
                endNodeId: 'junction',
                id: 'incoming-west',
                profile: 'one-way-one-lane',
                startNodeId: 'west',
            },
            {
                endNodeId: 'east',
                id: 'outgoing-east',
                profile: 'one-way-one-lane',
                startNodeId: 'junction',
            },
            {
                endNodeId: 'junction',
                id: 'incoming-north',
                profile: 'one-way-one-lane',
                startNodeId: 'north',
            },
        ],
    };
}
