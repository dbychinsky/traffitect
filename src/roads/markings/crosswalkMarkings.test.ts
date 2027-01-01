import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/roads/network';
import {
    ACUTE_CROSSING_JUNCTIONS_NETWORK,
    ACUTE_CROSSINGS_WITH_SHORT_STUB_NETWORK,
    ACUTE_T_JUNCTION_NETWORK,
    CLOSE_ANGLE_DOUBLE_SIDE_JUNCTION_NETWORK,
    CLOSE_ANGLE_CURVED_SIDE_JUNCTION_NETWORK,
    CROWDED_FOUR_WAY_JUNCTION_NETWORK,
    CURVED_MAIN_DOUBLE_YELLOW_JUNCTION_NETWORK,
    MIXED_WIDTH_T_JUNCTION_NETWORK,
    PERPENDICULAR_T_JUNCTION_NETWORK,
    SHALLOW_Y_JUNCTION_NETWORK,
    SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK,
} from '#/roads/junctionRounding.fixture';
import {
    buildRoadCrosswalks,
    createCrosswalkStripeMarkings,
    createSegmentRoadCrosswalk,
    type CrosswalkStripeMarking,
    type RoadCrosswalk,
} from '#/roads/markings/crosswalkMarkings';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import type { RoadPoint } from '#/roads/model';
import {
    createRoadRenderLayout,
    sampleJunctionBoundarySegment,
} from '#/roads/roadGeometry';
import { buildRoadMarkings } from '#/roads/markings/roadMarkings';
import { ONE_WAY_BYPASS_NETWORK } from '#/traffic/vehicles/closeJunctionLoop.fixture';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    createTrafficSignPlacements,
    type TrafficSignPlacement,
} from '#/traffic/signs/trafficSignPlacement';
import type { TrafficSign } from '#/roads/trafficSigns';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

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
            CURVED_MAIN_DOUBLE_YELLOW_JUNCTION_NETWORK,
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

    it('omits crossings when close road mouths leave no sidewalk corner', () => {
        for (const network of [
            CLOSE_ANGLE_DOUBLE_SIDE_JUNCTION_NETWORK,
            CLOSE_ANGLE_CURVED_SIDE_JUNCTION_NETWORK,
        ]) {
            expect(buildCrosswalks(network)).toHaveLength(0);
        }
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

    it.each(['stop', 'yield'] as const)(
        'moves the %s marking behind a crosswalk when the sign stands on it',
        (type) => {
            const network: RoadNetwork = PERPENDICULAR_T_JUNCTION_NETWORK;
            const laneGraph = buildLaneGraph(network);
            const layout = createRoadRenderLayout(network);
            const crosswalks: readonly RoadCrosswalk[] =
                buildCrosswalks(network);
            const crosswalk: RoadCrosswalk = crosswalks.find(
                (candidate) =>
                    candidate.approach.segmentId === 'main-west' &&
                    candidate.approach.nodeId === 'junction',
            )!;
            const placement: TrafficSignPlacement = createTrafficSignPlacements(
                network,
                laneGraph,
            ).find(
                (candidate) =>
                    candidate.segmentId === 'main-west' &&
                    candidate.nodeId === 'junction',
            )!;
            // The sign projection falls inside the crossing area.
            const sign: TrafficSign = {
                ...createSign(placement, type),
                position: crosswalk.center,
            };
            const markingPoints: readonly RoadPoint[] = buildRoadMarkings(
                layout,
                { crosswalks, laneGraph, trafficSigns: [sign] },
            ).markings.flatMap((marking) =>
                marking.kind === 'stop-line'
                    ? marking.path.points
                    : marking.kind === 'yield-line'
                      ? marking.triangles.flatMap((triangle) => [
                            triangle.leftBase,
                            triangle.rightBase,
                            triangle.tip,
                        ])
                      : [],
            );
            const crossingHalfDepth: number =
                (crosswalk.nearEdgeDistance - crosswalk.farEdgeDistance) / 2;

            expect(markingPoints.length).toBeGreaterThan(0);
            for (const point of markingPoints) {
                // Distance from the crossing centre line towards the approach.
                expect(
                    (point.x - crosswalk.center.x) *
                        crosswalk.junctionDirection.x +
                        (point.z - crosswalk.center.z) *
                            crosswalk.junctionDirection.z,
                ).toBeGreaterThanOrEqual(crossingHalfDepth - 1e-6);
            }
        },
    );
});

function buildCrosswalks(
    network: RoadNetwork,
    roadsideTreatment: 'none' | 'curb' | 'sidewalk' = 'sidewalk',
): readonly RoadCrosswalk[] {
    const layout = createRoadRenderLayout(network);

    return buildRoadCrosswalks(layout, buildLaneGraph(network), {
        roadsideTreatment,
        standard: DEFAULT_ROAD_MARKING_STANDARD,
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

describe('crosswalks on approaches with a slanted junction mouth', () => {
    it('keeps every stripe clear of the junction boundary', () => {
        const layout = createRoadRenderLayout(ONE_WAY_BYPASS_NETWORK);
        const crosswalks: readonly RoadCrosswalk[] = buildRoadCrosswalks(
            layout,
            buildLaneGraph(ONE_WAY_BYPASS_NETWORK),
            {
                roadsideTreatment: 'sidewalk',
                standard: DEFAULT_ROAD_MARKING_STANDARD,
            },
        );
        const stripes: readonly CrosswalkStripeMarking[] =
            createCrosswalkStripeMarkings(
                crosswalks,
                DEFAULT_ROAD_MARKING_STANDARD,
            );
        const oneWayStripes: readonly CrosswalkStripeMarking[] = stripes.filter(
            (stripe) => stripe.crosswalkId.includes('segment-7'),
        );

        expect(oneWayStripes.length).toBeGreaterThan(0);

        for (const stripe of oneWayStripes) {
            const junctionId: string =
                crosswalks.find(({ id }) => id === stripe.crosswalkId)
                    ?.junctionId ?? '';
            const junction = layout.junctions.find(
                ({ nodeId }) => nodeId === junctionId,
            );
            const boundary: readonly RoadPoint[] =
                junction?.boundarySegments.flatMap((segment) =>
                    sampleJunctionBoundarySegment(segment).slice(0, -1),
                ) ?? [];

            expect(boundary.length).toBeGreaterThan(2);
            for (const corner of stripe.corners) {
                expect(distanceToPolygon(corner, boundary)).toBeGreaterThan(
                    DEFAULT_ROAD_MARKING_STANDARD.crosswalk.junctionClearance -
                        1e-6,
                );
            }
        }
    });
});

describe('road lines at a crosswalk', () => {
    it('ends the lines of a slanted approach at its crosswalk', () => {
        const layout = createRoadRenderLayout(ONE_WAY_BYPASS_NETWORK);
        const crosswalks: readonly RoadCrosswalk[] = buildRoadCrosswalks(
            layout,
            buildLaneGraph(ONE_WAY_BYPASS_NETWORK),
            {
                roadsideTreatment: 'sidewalk',
                standard: DEFAULT_ROAD_MARKING_STANDARD,
            },
        );
        const section = layout.sections.find(({ id }) => id === 'segment-7');
        const startCrosswalk = crosswalks.find(
            ({ id }) => id === 'crosswalk:node-6:segment-7',
        );
        const endCrosswalk = crosswalks.find(
            ({ id }) => id === 'crosswalk:node-7:segment-7',
        );

        if (
            section === undefined ||
            startCrosswalk === undefined ||
            endCrosswalk === undefined
        ) {
            throw new Error('The one-way fixture lost a section or crosswalk.');
        }

        const sectionLength: number = calculateRoadPathLength(
            section.pathPoints,
        );
        const edgeMarkings = buildRoadMarkings(layout, { crosswalks })
            .markings.filter(
                (marking) =>
                    marking.parent.type === 'section' &&
                    marking.parent.id === 'segment-7' &&
                    marking.role === 'road-edge' &&
                    'path' in marking,
            )
            .map((marking) => ('path' in marking ? marking.path : null));

        expect(edgeMarkings.length).toBeGreaterThan(0);
        for (const path of edgeMarkings) {
            expect(path?.startDistance).toBeGreaterThanOrEqual(
                startCrosswalk.nearEdgeDistance - 1e-6,
            );
            expect(path?.endDistance).toBeLessThanOrEqual(
                sectionLength - endCrosswalk.nearEdgeDistance + 1e-6,
            );
        }
    });
});

function distanceToPolygon(
    point: RoadPoint,
    polygon: readonly RoadPoint[],
): number {
    return Math.min(
        ...polygon.map((start, index) => {
            const end: RoadPoint = polygon[(index + 1) % polygon.length];
            const dx: number = end.x - start.x;
            const dz: number = end.z - start.z;
            const progress: number = Math.max(
                0,
                Math.min(
                    1,
                    ((point.x - start.x) * dx + (point.z - start.z) * dz) /
                        (dx * dx + dz * dz || 1),
                ),
            );

            return Math.hypot(
                point.x - start.x - progress * dx,
                point.z - start.z - progress * dz,
            );
        }),
    );
}

describe('crosswalks at a compact junction', () => {
    it('builds a crosswalk on every approach although the road mouths overlap', () => {
        const layout = createRoadRenderLayout(
            CROWDED_FOUR_WAY_JUNCTION_NETWORK,
        );
        const crosswalks: readonly RoadCrosswalk[] = buildRoadCrosswalks(
            layout,
            buildLaneGraph(CROWDED_FOUR_WAY_JUNCTION_NETWORK),
            {
                roadsideTreatment: 'sidewalk',
                standard: DEFAULT_ROAD_MARKING_STANDARD,
            },
        );

        expect(
            layout.junctions.find(({ nodeId }) => nodeId === 'node-3')
                ?.isCompact,
        ).toBe(true);
        expect(
            crosswalks
                .filter(({ junctionId }) => junctionId === 'node-3')
                .map(({ approach }) => approach.segmentId)
                .sort(),
        ).toEqual(['segment-10', 'segment-2', 'segment-4', 'segment-7']);
    });
});

describe('crosswalks at acute crossings', () => {
    it.each([
        { depth: 0.16, fitsShortApproach: true },
        {
            depth: DEFAULT_ROAD_MARKING_STANDARD.crosswalk.crossingDepth,
            fitsShortApproach: false,
        },
    ])(
        'moves crossings clear of neighbours without shrinking the selected depth $depth',
        ({ depth, fitsShortApproach }) => {
            const layout = createRoadRenderLayout(
                ACUTE_CROSSING_JUNCTIONS_NETWORK,
            );
            const crosswalks: readonly RoadCrosswalk[] = buildRoadCrosswalks(
                layout,
                buildLaneGraph(ACUTE_CROSSING_JUNCTIONS_NETWORK),
                {
                    roadsideTreatment: 'sidewalk',
                    standard: {
                        ...DEFAULT_ROAD_MARKING_STANDARD,
                        crosswalk: {
                            ...DEFAULT_ROAD_MARKING_STANDARD.crosswalk,
                            crossingDepth: depth,
                        },
                    },
                },
            );
            const approachesAt = (junctionId: string): readonly string[] =>
                crosswalks
                    .filter((crosswalk) => crosswalk.junctionId === junctionId)
                    .map(({ approach }) => approach.segmentId)
                    .sort();

            expect(approachesAt('node-10')).toEqual([
                'segment-12',
                'segment-15',
                'segment-16',
                'segment-5',
            ]);
            expect(approachesAt('node-11')).toEqual([
                // The legacy depth fits; the 6-foot crossing reaches beyond the
                // short approach while clearing the slanted junction boundary.
                ...(fitsShortApproach ? ['segment-13'] : []),
                'segment-14',
                'segment-15',
                'segment-3',
            ]);
            expect(crosswalks.every(hasValidCrossingArea)).toBe(true);
            for (const crosswalk of crosswalks) {
                expect(
                    crosswalk.nearEdgeDistance - crosswalk.farEdgeDistance,
                ).toBeCloseTo(depth);
            }

            for (const [index, first] of crosswalks.entries()) {
                for (const second of crosswalks.slice(index + 1)) {
                    expect(
                        first.crossingPolygon.some((corner) =>
                            isInsideConvexQuad(corner, second.crossingPolygon),
                        ),
                    ).toBe(false);
                }
            }
        },
    );
});

function isInsideConvexQuad(
    point: RoadPoint,
    quad: readonly RoadPoint[],
): boolean {
    // Crossings may touch at a shared corner, so a small tolerance is used.
    const crossProducts: readonly number[] = quad.map((start, index) => {
        const end: RoadPoint = quad[(index + 1) % quad.length];

        return (
            (end.x - start.x) * (point.z - start.z) -
            (end.z - start.z) * (point.x - start.x)
        );
    });

    return (
        crossProducts.every((cross) => cross > 1e-6) ||
        crossProducts.every((cross) => cross < -1e-6)
    );
}

describe('crosswalks at acute crossings with capped trims', () => {
    it('keeps road openings and crosswalks when the trim cap or a short stub would make road mouths cross', () => {
        const layout = createRoadRenderLayout(
            ACUTE_CROSSINGS_WITH_SHORT_STUB_NETWORK,
        );
        const crosswalks: readonly RoadCrosswalk[] = buildRoadCrosswalks(
            layout,
            buildLaneGraph(ACUTE_CROSSINGS_WITH_SHORT_STUB_NETWORK),
            {
                roadsideTreatment: 'sidewalk',
                standard: DEFAULT_ROAD_MARKING_STANDARD,
            },
        );

        for (const junctionId of ['node-11', 'node-12']) {
            const junction = layout.junctions.find(
                ({ nodeId }) => nodeId === junctionId,
            );

            expect(
                junction?.boundarySegments.filter(
                    (segment) =>
                        segment.kind === 'line' && segment.isRoadOpening,
                ),
            ).toHaveLength(4);
            expect(
                crosswalks.filter(
                    (crosswalk) => crosswalk.junctionId === junctionId,
                ),
            ).toHaveLength(4);
        }
    });
});

describe('segment crosswalks of asymmetric roads', () => {
    it.each([
        ['asymmetric-1-forward-2-backward', -0.9375, 0.9375],
        ['asymmetric-2-forward-1-backward', -0.9375, 0.9375],
        ['asymmetric-2-forward-3-backward', -1.5625, 1.5625],
        ['asymmetric-3-forward-2-backward', -1.5625, 1.5625],
        ['two-lane', -0.625, 0.625],
        ['four-lane', -1.25, 1.25],
    ] as const)(
        'spans the signed pavement boundaries of %s',
        (profile, leftOffset, rightOffset) => {
            const crosswalk: RoadCrosswalk | null = createSegmentRoadCrosswalk(
                'crosswalk',
                'segment',
                profile,
                [
                    { x: 0, z: 0 },
                    { x: 10, z: 0 },
                ],
                5,
                DEFAULT_ROAD_MARKING_STANDARD,
            );

            expect(crosswalk?.roadEdgeOffsets).toEqual([
                leftOffset,
                rightOffset,
            ]);

            const zValues: readonly number[] =
                crosswalk?.crossingPolygon.map((point) => point.z) ?? [];

            expect(Math.min(...zValues)).toBeCloseTo(leftOffset, 6);
            expect(Math.max(...zValues)).toBeCloseTo(rightOffset, 6);
        },
    );
});
