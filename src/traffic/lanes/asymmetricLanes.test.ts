import { describe, expect, it } from 'vitest';
import {
    createAsymmetricGeometryFixtures,
    type AsymmetricGeometryFixture,
} from '#/roads/asymmetricGeometryFixtures';
import {
    getRoadProfileDescriptor,
    reverseAsymmetricRoadProfile,
    type AsymmetricRoadProfile,
    type RoadPoint,
    type RoadProfile,
    type RoadProfileDefinition,
} from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import {
    calculatePathOffsetPoint,
    createCurvedRoadPath,
    createRoadRenderLayout,
    isVehiclePathWithinPavement,
    trimRoadPath,
} from '#/roads/roadGeometry';
import {
    createAsymmetricFixtureLanes,
    createFixtureSectionLanes,
    getFixtureSectionNodeId,
} from '#/traffic/lanes/asymmetricFixtureLanes';
import {
    buildLaneGraph,
    createPhysicalSegmentLanes,
    type PhysicalLane,
    type PhysicalLaneSegment,
} from '#/traffic/lanes/laneGraph';

const LANE_WIDTH: number = 0.625;
const PRECISION: number = 6;
/**
 * Width tolerance for lane containment. Outer lane edges coincide with the
 * pavement boundary, which 24-segment end caps and the tangent transition at
 * curved junction approaches cut by up to 0.01 world units on each side.
 */
const LANE_CONTAINMENT_TOLERANCE: number = 0.04;
const CONTAINMENT_PROBE_LENGTH: number = 0.01;

interface AsymmetricLaneExpectation {
    readonly profile: AsymmetricRoadProfile;
    readonly forwardOffsets: readonly number[];
    readonly backwardOffsets: readonly number[];
    readonly leftBoundary: number;
    readonly rightBoundary: number;
}

/** Signed centre offsets from the outermost lane toward the reference path. */
const ASYMMETRIC_EXPECTATIONS: readonly AsymmetricLaneExpectation[] = [
    {
        profile: 'asymmetric-1-forward-2-backward',
        forwardOffsets: [0.625],
        backwardOffsets: [-0.625, 0],
        leftBoundary: -0.9375,
        rightBoundary: 0.9375,
    },
    {
        profile: 'asymmetric-2-forward-1-backward',
        forwardOffsets: [0.625, 0],
        backwardOffsets: [-0.625],
        leftBoundary: -0.9375,
        rightBoundary: 0.9375,
    },
    {
        profile: 'asymmetric-2-forward-3-backward',
        forwardOffsets: [1.25, 0.625],
        backwardOffsets: [-1.25, -0.625, 0],
        leftBoundary: -1.5625,
        rightBoundary: 1.5625,
    },
    {
        profile: 'asymmetric-3-forward-2-backward',
        forwardOffsets: [1.25, 0.625, 0],
        backwardOffsets: [-1.25, -0.625],
        leftBoundary: -1.5625,
        rightBoundary: 1.5625,
    },
];

const STRAIGHT_PATH: readonly RoadPoint[] = [
    { x: -5, z: 0 },
    { x: 5, z: 0 },
];

const CURVED_PATH: readonly RoadPoint[] = createCurvedRoadPath([
    { x: -5, z: 0 },
    { x: 0, z: 2.4 },
    { x: 5, z: 0 },
]);

function createSegment(
    profile: RoadProfileDefinition,
    referencePath: readonly RoadPoint[],
    trimmedReferencePath: readonly RoadPoint[] = referencePath,
): PhysicalLaneSegment {
    return {
        id: 'segment',
        startNodeId: 'start',
        endNodeId: 'end',
        profile,
        referencePath,
        trimmedReferencePath,
    };
}

function getLanes(
    lanes: readonly PhysicalLane[],
    direction: PhysicalLane['direction'],
): readonly PhysicalLane[] {
    return lanes.filter((lane) => lane.direction === direction);
}

/** Returns the unit right-hand normal used by the reference path offsets. */
function getReferenceNormal(path: readonly RoadPoint[]): RoadPoint {
    const offsetPoint: RoadPoint = calculatePathOffsetPoint(path, 0, 1);

    return { x: offsetPoint.x - path[0].x, z: offsetPoint.z - path[0].z };
}

/** Returns the signed offset of a point from a straight reference path. */
function getSignedOffset(path: readonly RoadPoint[], point: RoadPoint): number {
    const normal: RoadPoint = getReferenceNormal(path);

    return (point.x - path[0].x) * normal.x + (point.z - path[0].z) * normal.z;
}

/** Returns the forward-ordered centerline of a lane. */
function getForwardOrderedCenterline(lane: PhysicalLane): readonly RoadPoint[] {
    return lane.direction === 'forward'
        ? lane.centerline
        : [...lane.centerline].reverse();
}

/** Returns the side of the lane relative to its own direction of travel. */
function getTravelSide(lane: PhysicalLane, referencePoint: RoadPoint): number {
    const [first, second] = lane.centerline;
    const travelX: number = second.x - first.x;
    const travelZ: number = second.z - first.z;

    return Math.sign(
        travelX * (first.z - referencePoint.z) -
            travelZ * (first.x - referencePoint.x),
    );
}

function rotatePath(
    path: readonly RoadPoint[],
    angle: number,
): readonly RoadPoint[] {
    return path.map((point) => ({
        x: point.x * Math.cos(angle) - point.z * Math.sin(angle),
        z: point.x * Math.sin(angle) + point.z * Math.cos(angle),
    }));
}

function distanceToPolyline(
    point: RoadPoint,
    path: readonly RoadPoint[],
): number {
    let nearest: number = Infinity;

    for (let index: number = 1; index < path.length; index += 1) {
        const start: RoadPoint = path[index - 1];
        const end: RoadPoint = path[index];
        const lengthSquared: number =
            (end.x - start.x) ** 2 + (end.z - start.z) ** 2;
        const progress: number = Math.min(
            1,
            Math.max(
                0,
                ((point.x - start.x) * (end.x - start.x) +
                    (point.z - start.z) * (end.z - start.z)) /
                    lengthSquared,
            ),
        );

        nearest = Math.min(
            nearest,
            Math.hypot(
                point.x - (start.x + (end.x - start.x) * progress),
                point.z - (start.z + (end.z - start.z) * progress),
            ),
        );
    }

    return nearest;
}

function expectSamePoint(actual: RoadPoint, expected: RoadPoint): void {
    expect(actual.x).toBeCloseTo(expected.x, PRECISION);
    expect(actual.z).toBeCloseTo(expected.z, PRECISION);
}

describe('createPhysicalSegmentLanes for asymmetric profiles', () => {
    it.each(ASYMMETRIC_EXPECTATIONS)(
        'creates exact lane counts, widths and stable IDs for $profile',
        ({ profile, forwardOffsets, backwardOffsets }) => {
            const lanes = createPhysicalSegmentLanes(
                createSegment(profile, STRAIGHT_PATH),
            );

            expect(getLanes(lanes, 'forward')).toHaveLength(
                forwardOffsets.length,
            );
            expect(getLanes(lanes, 'backward')).toHaveLength(
                backwardOffsets.length,
            );
            expect(lanes.map((lane) => lane.id)).toEqual([
                ...forwardOffsets.map((_, index) => `segment:forward:${index}`),
                ...backwardOffsets.map(
                    (_, index) => `segment:backward:${index}`,
                ),
            ]);
            expect(lanes.map((lane) => lane.index)).toEqual([
                ...forwardOffsets.map((_, index) => index),
                ...backwardOffsets.map((_, index) => index),
            ]);

            for (const lane of lanes) {
                expect(lane.width).toBe(LANE_WIDTH);
                expect(lane.segmentId).toBe('segment');
                expect(lane.roadProfile).toBe(profile);
            }

            expect(
                createPhysicalSegmentLanes(
                    createSegment(profile, STRAIGHT_PATH),
                ),
            ).toEqual(lanes);
        },
    );

    it.each(ASYMMETRIC_EXPECTATIONS)(
        'places straight centerlines at signed offsets inside the $profile pavement',
        ({
            profile,
            forwardOffsets,
            backwardOffsets,
            leftBoundary,
            rightBoundary,
        }) => {
            const lanes = createPhysicalSegmentLanes(
                createSegment(profile, STRAIGHT_PATH),
            );
            const descriptor = getRoadProfileDescriptor(profile);

            expect(descriptor.leftBoundaryOffset).toBeCloseTo(leftBoundary);
            expect(descriptor.rightBoundaryOffset).toBeCloseTo(rightBoundary);

            for (const [direction, offsets] of [
                ['forward', forwardOffsets],
                ['backward', backwardOffsets],
            ] as const) {
                getLanes(lanes, direction).forEach((lane, index) => {
                    for (const point of lane.centerline) {
                        expect(
                            getSignedOffset(STRAIGHT_PATH, point),
                        ).toBeCloseTo(offsets[index], PRECISION);
                    }
                });
            }

            const sortedOffsets: readonly number[] = [
                ...forwardOffsets,
                ...backwardOffsets,
            ].sort((first, second) => first - second);

            expect(sortedOffsets[0] - LANE_WIDTH / 2).toBeCloseTo(
                leftBoundary,
                PRECISION,
            );
            expect(sortedOffsets.at(-1)! + LANE_WIDTH / 2).toBeCloseTo(
                rightBoundary,
                PRECISION,
            );

            for (let index: number = 1; index < sortedOffsets.length; index++) {
                expect(
                    sortedOffsets[index] - sortedOffsets[index - 1],
                ).toBeCloseTo(LANE_WIDTH, PRECISION);
            }
        },
    );

    it.each(ASYMMETRIC_EXPECTATIONS)(
        'orders $profile lanes from the outermost lane toward the reference path',
        ({ profile }) => {
            const lanes = createPhysicalSegmentLanes(
                createSegment(profile, STRAIGHT_PATH),
            );

            for (const direction of ['forward', 'backward'] as const) {
                const distances: readonly number[] = getLanes(
                    lanes,
                    direction,
                ).map((lane) =>
                    Math.abs(
                        getSignedOffset(STRAIGHT_PATH, lane.centerline[0]),
                    ),
                );

                for (let index: number = 1; index < distances.length; index++) {
                    expect(distances[index]).toBeLessThan(distances[index - 1]);
                }
            }
        },
    );

    it.each(ASYMMETRIC_EXPECTATIONS)(
        'orients $profile lanes in their direction of travel',
        ({ profile }) => {
            const lanes = createPhysicalSegmentLanes(
                createSegment(profile, STRAIGHT_PATH),
            );
            const referencePoint: RoadPoint = {
                x: 0,
                z: getRoadProfileDescriptor(profile).centerOffset,
            };

            for (const lane of getLanes(lanes, 'forward')) {
                expect(lane.startNodeId).toBe('start');
                expect(lane.endNodeId).toBe('end');
                expect(lane.centerline[0].x).toBeCloseTo(STRAIGHT_PATH[0].x);
                expect(lane.centerline.at(-1)!.x).toBeCloseTo(
                    STRAIGHT_PATH[1].x,
                );
            }

            for (const lane of getLanes(lanes, 'backward')) {
                expect(lane.startNodeId).toBe('end');
                expect(lane.endNodeId).toBe('start');
                expect(lane.centerline[0].x).toBeCloseTo(STRAIGHT_PATH[1].x);
                expect(lane.centerline.at(-1)!.x).toBeCloseTo(
                    STRAIGHT_PATH[0].x,
                );
            }

            const travelSides: ReadonlySet<number> = new Set(
                lanes.map((lane) => getTravelSide(lane, referencePoint)),
            );

            expect(travelSides.size).toBe(1);
        },
    );

    it.each(ASYMMETRIC_EXPECTATIONS)(
        'follows curved reference paths for $profile',
        ({ profile, forwardOffsets, backwardOffsets }) => {
            const lanes = createPhysicalSegmentLanes(
                createSegment(profile, CURVED_PATH),
            );
            const offsets: readonly number[] = [
                ...forwardOffsets,
                ...backwardOffsets,
            ];

            expect(lanes).toHaveLength(offsets.length);

            lanes.forEach((lane, laneIndex) => {
                const centerline: readonly RoadPoint[] =
                    getForwardOrderedCenterline(lane);

                expect(centerline).toHaveLength(CURVED_PATH.length);

                centerline.forEach((point, pointIndex) => {
                    expect(Number.isFinite(point.x)).toBe(true);
                    expect(Number.isFinite(point.z)).toBe(true);
                    expectSamePoint(
                        point,
                        calculatePathOffsetPoint(
                            CURVED_PATH,
                            pointIndex,
                            offsets[laneIndex],
                        ),
                    );
                });

                for (const point of centerline.slice(1, -1)) {
                    expect(distanceToPolyline(point, CURVED_PATH)).toBeCloseTo(
                        Math.abs(offsets[laneIndex]),
                        2,
                    );
                }
            });
        },
    );

    it.each(ASYMMETRIC_EXPECTATIONS)(
        'matches the reversed orientation of $profile',
        ({ profile }) => {
            const reversedPath: readonly RoadPoint[] = [
                ...CURVED_PATH,
            ].reverse();
            const lanes = createPhysicalSegmentLanes(
                createSegment(profile, CURVED_PATH),
            );
            const reversedLanes = createPhysicalSegmentLanes({
                ...createSegment(
                    reverseAsymmetricRoadProfile(profile),
                    reversedPath,
                ),
                startNodeId: 'end',
                endNodeId: 'start',
            });
            const describeLane = (lane: PhysicalLane): string =>
                `${lane.startNodeId}>${lane.endNodeId}:${lane.index}:${lane.centerline
                    .map(
                        (point) =>
                            `${point.x.toFixed(6)},${point.z.toFixed(6)}`,
                    )
                    .join(';')}`;

            expect(reversedLanes).toHaveLength(lanes.length);
            expect(reversedLanes.map(describeLane).sort()).toEqual(
                lanes.map(describeLane).sort(),
            );
            expect(getLanes(reversedLanes, 'forward')).toHaveLength(
                getLanes(lanes, 'backward').length,
            );
        },
    );

    it.each(ASYMMETRIC_EXPECTATIONS)(
        'rotates $profile lanes with the road',
        ({ profile, forwardOffsets, backwardOffsets }) => {
            const rotatedPath: readonly RoadPoint[] = rotatePath(
                STRAIGHT_PATH,
                (37 * Math.PI) / 180,
            );
            const lanes = createPhysicalSegmentLanes(
                createSegment(profile, rotatedPath),
            );

            [...forwardOffsets, ...backwardOffsets].forEach((offset, index) => {
                for (const point of lanes[index].centerline) {
                    expect(getSignedOffset(rotatedPath, point)).toBeCloseTo(
                        offset,
                        PRECISION,
                    );
                }
            });
        },
    );

    it.each(ASYMMETRIC_EXPECTATIONS)(
        'ends $profile lanes at trimmed junction approaches',
        ({ profile, forwardOffsets, backwardOffsets }) => {
            const trimmedPath: readonly RoadPoint[] = trimRoadPath(
                CURVED_PATH,
                1.4,
                0,
            );
            const lanes = createPhysicalSegmentLanes(
                createSegment(profile, CURVED_PATH, trimmedPath),
            );
            const offsets: readonly number[] = [
                ...forwardOffsets,
                ...backwardOffsets,
            ];

            lanes.forEach((lane, index) => {
                const centerline: readonly RoadPoint[] =
                    getForwardOrderedCenterline(lane);

                expectSamePoint(
                    centerline[0],
                    calculatePathOffsetPoint(trimmedPath, 0, offsets[index]),
                );
                expectSamePoint(
                    centerline.at(-1)!,
                    calculatePathOffsetPoint(
                        CURVED_PATH,
                        CURVED_PATH.length - 1,
                        offsets[index],
                    ),
                );
            });
        },
    );

    it('creates no lanes for degenerate or non-finite paths', () => {
        expect(
            createPhysicalSegmentLanes(
                createSegment('asymmetric-2-forward-3-backward', [
                    { x: 1, z: 1 },
                    { x: 1, z: 1 },
                ]),
            ),
        ).toEqual([]);
        expect(
            createPhysicalSegmentLanes(
                createSegment('asymmetric-2-forward-3-backward', [
                    { x: 0, z: 0 },
                    { x: Number.NaN, z: 1 },
                ]),
            ),
        ).toEqual([]);
    });
});

describe('asymmetric fixture lanes', () => {
    const fixtures: readonly AsymmetricGeometryFixture[] =
        createAsymmetricGeometryFixtures();

    it('generates the profile lane counts for every fixture section', () => {
        for (const fixture of fixtures) {
            for (const section of fixture.sections) {
                const descriptor = getRoadProfileDescriptor(section.profile);
                const lanes = createFixtureSectionLanes(section);

                expect(getLanes(lanes, 'forward')).toHaveLength(
                    descriptor.forwardLaneCount,
                );
                expect(getLanes(lanes, 'backward')).toHaveLength(
                    descriptor.backwardLaneCount,
                );
            }

            expect(createAsymmetricFixtureLanes(fixture)).toHaveLength(
                fixture.sections.reduce(
                    (total, section) =>
                        total +
                        getRoadProfileDescriptor(section.profile)
                            .totalLaneCount,
                    0,
                ),
            );
        }
    });

    it('shares the junction node and ends lanes at trimmed approaches', () => {
        const junctionSections = fixtures.flatMap((fixture) =>
            fixture.sections.filter((section) => section.junctionId !== null),
        );

        expect(junctionSections.length).toBeGreaterThan(0);

        for (const section of junctionSections) {
            const descriptor = getRoadProfileDescriptor(section.profile);
            const atStart: boolean = section.junctionEndpoint === 'start';
            const junctionPointIndex: number = atStart
                ? 0
                : section.pathPoints.length - 1;

            expect(
                getFixtureSectionNodeId(section, atStart ? 'start' : 'end'),
            ).toBe(section.junctionId);

            for (const lane of createFixtureSectionLanes(section)) {
                const offsets: readonly number[] =
                    lane.direction === 'forward'
                        ? descriptor.forwardLaneCenterOffsets
                        : descriptor.backwardLaneCenterOffsets;
                const centerline: readonly RoadPoint[] =
                    getForwardOrderedCenterline(lane);
                const junctionEndpoint: RoadPoint = atStart
                    ? centerline[0]
                    : centerline.at(-1)!;

                expectSamePoint(
                    junctionEndpoint,
                    calculatePathOffsetPoint(
                        section.pathPoints,
                        junctionPointIndex,
                        offsets[lane.index],
                    ),
                );
                expect(
                    (lane.direction === 'forward') === atStart
                        ? lane.startNodeId
                        : lane.endNodeId,
                ).toBe(section.junctionId);
            }
        }
    });

    it('keeps every physical lane inside the actual fixture pavement', () => {
        for (const fixture of fixtures) {
            for (const lane of createAsymmetricFixtureLanes(fixture)) {
                expect(
                    isVehiclePathWithinPavement(
                        fixture,
                        lane.centerline,
                        CONTAINMENT_PROBE_LENGTH,
                        lane.width - LANE_CONTAINMENT_TOLERANCE,
                    ),
                    `${fixture.id} ${lane.id}`,
                ).toBe(true);
            }
        }
    });
});

describe('createPhysicalSegmentLanes compatibility', () => {
    const EXISTING_PROFILES: readonly RoadProfile[] = [
        'two-lane',
        'four-lane',
        'one-way-one-lane',
        'one-way-two-lane',
        'one-way-four-lane',
    ];

    it.each(EXISTING_PROFILES)(
        'matches buildLaneGraph geometry for straight and curved %s roads',
        (profile) => {
            const network: RoadNetwork = {
                nodes: [
                    { id: 'a', point: { x: -6, z: 0 } },
                    { id: 'b', point: { x: 6, z: 0 } },
                    { id: 'c', point: { x: 6, z: 9 } },
                ],
                segments: [
                    {
                        id: 'straight',
                        startNodeId: 'a',
                        endNodeId: 'b',
                        profile,
                    },
                    {
                        id: 'curved',
                        startNodeId: 'b',
                        endNodeId: 'c',
                        profile,
                        controlPoint: { x: 9, z: 4 },
                    },
                ],
            };
            const graphLanes = buildLaneGraph(network).lanes;
            const sections = createRoadRenderLayout(network).sections;
            const fullPaths: ReadonlyMap<string, readonly RoadPoint[]> =
                new Map([
                    [
                        'straight',
                        [network.nodes[0].point, network.nodes[1].point],
                    ],
                    [
                        'curved',
                        createCurvedRoadPath([
                            network.nodes[1].point,
                            { x: 9, z: 4 },
                            network.nodes[2].point,
                        ]),
                    ],
                ]);
            const physicalLanes = network.segments.flatMap((segment) => {
                const section = sections.find(
                    (candidate) => candidate.id === segment.id,
                );
                const referencePath: readonly RoadPoint[] =
                    fullPaths.get(segment.id) ?? [];

                return createPhysicalSegmentLanes({
                    id: segment.id,
                    startNodeId: segment.startNodeId,
                    endNodeId: segment.endNodeId,
                    profile: segment.profile,
                    referencePath,
                    trimmedReferencePath:
                        section !== undefined &&
                        (section.hasStartJunction || section.hasEndJunction)
                            ? section.pathPoints
                            : referencePath,
                });
            });
            const describeLane = (lane: PhysicalLane) => ({
                id: lane.id,
                segmentId: lane.segmentId,
                roadProfile: lane.roadProfile,
                index: lane.index,
                direction: lane.direction,
                startNodeId: lane.startNodeId,
                endNodeId: lane.endNodeId,
                centerline: lane.centerline,
                width: lane.width,
            });

            expect(
                physicalLanes
                    .map(describeLane)
                    .sort((first, second) => first.id.localeCompare(second.id)),
            ).toEqual(
                graphLanes
                    .map(describeLane)
                    .sort((first, second) => first.id.localeCompare(second.id)),
            );
        },
    );
});
