import { describe, expect, it } from 'vitest';
import {
    getRoadProfileDescriptor,
    type RoadPoint,
    type RoadProfileDefinition,
} from '#/roads/model';
import {
    createJunctionGeometryFromIncidentRoads,
    getOrientedRoadBoundaryOffsets,
    sampleJunctionBoundarySegment,
    type IncidentRoad,
} from '#/roads/roadJunctionGeometry';
import {
    calculatePolygonSignedArea,
    isPointInsideTriangle,
    triangulateRoadPolygon,
} from '#/roads/roadGeometryPrimitives';

const ASYMMETRIC_PROFILES: readonly RoadProfileDefinition[] = [
    'asymmetric-1-forward-2-backward',
    'asymmetric-2-forward-1-backward',
    'asymmetric-2-forward-3-backward',
    'asymmetric-3-forward-2-backward',
];

const NODE_POINT: RoadPoint = { x: 0, z: 0 };

describe('oriented junction boundaries', () => {
    it.each(ASYMMETRIC_PROFILES)(
        'preserves signed boundaries at both endpoints for %s',
        (profile) => {
            const descriptor = getRoadProfileDescriptor(profile);

            expect(getOrientedRoadBoundaryOffsets(profile, true)).toEqual({
                leftBoundaryOffset: descriptor.leftBoundaryOffset,
                rightBoundaryOffset: descriptor.rightBoundaryOffset,
            });
            expect(getOrientedRoadBoundaryOffsets(profile, false)).toEqual({
                leftBoundaryOffset: -descriptor.rightBoundaryOffset,
                rightBoundaryOffset: -descriptor.leftBoundaryOffset,
            });
        },
    );

    it.each([
        'two-lane',
        'four-lane',
        'one-way-one-lane',
        'one-way-two-lane',
        'one-way-four-lane',
    ] satisfies readonly RoadProfileDefinition[])(
        'preserves centered boundaries when reversing %s',
        (profile) => {
            expect(getOrientedRoadBoundaryOffsets(profile, true)).toEqual(
                getOrientedRoadBoundaryOffsets(profile, false),
            );
        },
    );
});

const CONTINUATION_PROFILES: readonly RoadProfileDefinition[] = [
    'one-way-one-lane',
    'two-lane',
    'four-lane',
    'one-way-four-lane',
    'asymmetric-1-forward-2-backward',
    'asymmetric-3-forward-2-backward',
];
const CONTINUATION_CASES = CONTINUATION_PROFILES.flatMap((first) =>
    CONTINUATION_PROFILES.map((second) => [first, second] as const),
);

describe('outer edge of a road that continues with another width', () => {
    it.each(CONTINUATION_CASES)(
        'joins %s and %s without a wedge or a kink',
        (first, second) => {
            for (const turn of [
                -60, -40, -25, -12, -6.3, 0, 3, 6.3, 12, 25, 40, 60,
            ]) {
                const roads = [
                    createApproach('first', first, Math.PI, 9),
                    createApproach('second', second, (turn * Math.PI) / 180, 9),
                    createApproach('side', 'four-lane', -Math.PI / 2, 30),
                ];
                const junction = createJunctionGeometryFromIncidentRoads(
                    NODE_POINT,
                    roads,
                );
                if (junction === null) throw new Error('Expected a junction.');

                const mouths = new Map(
                    roads.map((road) => [
                        road,
                        junction.trimsBySegmentId.get(road.segmentId) ?? 0,
                    ]),
                );
                // The contour runs from the second road to the first one here.
                const [start, end] = [roads[1], roads[0]].map((road, index) =>
                    offsetPoint(
                        {
                            x: road.direction.x * (mouths.get(road) ?? 0),
                            z: road.direction.z * (mouths.get(road) ?? 0),
                        },
                        { x: -road.direction.z, z: road.direction.x },
                        index === 0
                            ? road.rightBoundaryOffset
                            : road.leftBoundaryOffset,
                    ),
                );
                const outerEdge = junction.boundarySegments.find(
                    (segment) =>
                        getDistance(segment.start, start) < 0.001 &&
                        getDistance(segment.end, end) < 0.001,
                );
                if (outerEdge === undefined) {
                    throw new Error('Expected an outer edge.');
                }

                const points = sampleJunctionBoundarySegment(outerEdge);
                for (const point of points) {
                    for (const [road, trim] of mouths) {
                        if (road.segmentId === 'side') continue;
                        const reach: number =
                            point.x * road.direction.x +
                            point.z * road.direction.z;
                        expect(reach, `turn ${turn}`).toBeLessThanOrEqual(
                            trim + 0.001,
                        );
                    }
                }
                // Edge directions of both roads and of every sampled piece.
                const directions = [
                    { x: -roads[1].direction.x, z: -roads[1].direction.z },
                    ...points.slice(1).map((point, index) => ({
                        x: point.x - points[index].x,
                        z: point.z - points[index].z,
                    })),
                    roads[0].direction,
                ];
                for (let index = 1; index < directions.length; index += 1) {
                    expect(
                        getTurnDegrees(
                            directions[index - 1],
                            directions[index],
                        ),
                        `turn ${turn}`,
                    ).toBeLessThan(25);
                }
            }
        },
    );
});

describe('asymmetric multi-road junction geometry', () => {
    it.each(ASYMMETRIC_PROFILES)(
        'creates a valid four-way contour for %s',
        (profile) => {
            const junction = createJunctionGeometryFromIncidentRoads(
                NODE_POINT,
                createApproaches([profile, profile, profile, profile]),
            );

            expect(junction).not.toBeNull();
            expect(
                junction?.boundarySegments.filter(
                    (segment) =>
                        segment.kind === 'line' && segment.isRoadOpening,
                ),
            ).toHaveLength(4);
            expectValidTriangulation(junction?.points ?? []);
        },
    );

    it('joins mixed asymmetric, symmetric, and one-way approaches', () => {
        const roads = createApproaches([
            'asymmetric-1-forward-2-backward',
            'four-lane',
            'one-way-two-lane',
            'asymmetric-3-forward-2-backward',
        ]);
        const junction = createJunctionGeometryFromIncidentRoads(
            NODE_POINT,
            roads,
        );

        expect(junction).not.toBeNull();
        expect(
            junction?.boundarySegments.filter(
                (segment) => segment.kind === 'line' && segment.isRoadOpening,
            ),
        ).toHaveLength(4);
        for (const road of roads) {
            const trim: number =
                junction?.trimsBySegmentId.get(road.segmentId) ?? 0;
            const direction: RoadPoint = road.direction;
            const centrePoint: RoadPoint = {
                x: direction.x * trim,
                z: direction.z * trim,
            };
            const leftNormal: RoadPoint = {
                x: -direction.z,
                z: direction.x,
            };
            const expectedMouthPoints: readonly RoadPoint[] = [
                offsetPoint(centrePoint, leftNormal, road.leftBoundaryOffset),
                offsetPoint(centrePoint, leftNormal, road.rightBoundaryOffset),
            ];
            const actualOpeningPoints: readonly RoadPoint[] =
                junction?.boundarySegments
                    .filter(
                        (segment) =>
                            segment.kind === 'line' && segment.isRoadOpening,
                    )
                    .flatMap((segment) =>
                        segment.kind === 'line'
                            ? [segment.start, segment.end]
                            : [],
                    ) ?? [];

            for (const expectedPoint of expectedMouthPoints) {
                expect(
                    actualOpeningPoints.some((actualPoint) =>
                        arePointsEqual(actualPoint, expectedPoint),
                    ),
                ).toBe(true);
            }
        }
        expectValidTriangulation(junction?.points ?? []);
    });

    it('creates a T-junction from reversed and angled approaches', () => {
        const junction = createJunctionGeometryFromIncidentRoads(
            NODE_POINT,
            createApproaches(
                [
                    'asymmetric-2-forward-1-backward',
                    'asymmetric-2-forward-3-backward',
                    'two-lane',
                ],
                [0.1, Math.PI * 0.63, Math.PI * 1.48],
                [false, true, true],
            ),
        );

        expect(junction).not.toBeNull();
        expect(
            junction?.boundarySegments.filter(
                (segment) => segment.kind === 'line' && segment.isRoadOpening,
            ),
        ).toHaveLength(3);
        expectValidTriangulation(junction?.points ?? []);
    });

    it('supports valid curved approaches and rotated junctions', () => {
        const junction = createJunctionGeometryFromIncidentRoads(
            NODE_POINT,
            createApproaches(
                [
                    'asymmetric-1-forward-2-backward',
                    'asymmetric-3-forward-2-backward',
                    'asymmetric-2-forward-1-backward',
                    'four-lane',
                ],
                [0.43, 2.02, 3.61, 5.18],
                [true, false, true, false],
                true,
            ),
        );

        expect(junction).not.toBeNull();
        expectValidTriangulation(junction?.points ?? []);
    });

    it('rejects invalid incident geometry explicitly', () => {
        const invalidRoads: readonly IncidentRoad[] = [
            {
                ...createApproaches(['asymmetric-1-forward-2-backward'])[0],
                pathPoints: [
                    { x: Number.NaN, z: 0 },
                    { x: 10, z: 0 },
                ],
            },
            ...createApproaches(['two-lane', 'two-lane']),
        ];

        expect(
            createJunctionGeometryFromIncidentRoads(NODE_POINT, invalidRoads),
        ).toBeNull();
    });
});

function createApproaches(
    profiles: readonly RoadProfileDefinition[],
    angles: readonly number[] = profiles.map(
        (_, index) => (index * Math.PI * 2) / profiles.length,
    ),
    isStartingAtNode: readonly boolean[] = profiles.map(() => true),
    isCurved: boolean = false,
): readonly IncidentRoad[] {
    return profiles.map((profile, index) => {
        const angle: number = angles[index];
        const direction: RoadPoint = {
            x: Math.cos(angle),
            z: Math.sin(angle),
        };
        const pathPoints: readonly RoadPoint[] = isCurved
            ? [
                  NODE_POINT,
                  {
                      x: direction.x * 2 - direction.z * 0.18,
                      z: direction.z * 2 + direction.x * 0.18,
                  },
                  {
                      x: direction.x * 5,
                      z: direction.z * 5,
                  },
                  {
                      x: direction.x * 10,
                      z: direction.z * 10,
                  },
              ]
            : [
                  NODE_POINT,
                  {
                      x: direction.x * 10,
                      z: direction.z * 10,
                  },
              ];
        const boundaries = getOrientedRoadBoundaryOffsets(
            profile,
            isStartingAtNode[index],
        );

        return {
            segmentId: `road-${index}`,
            isCurve: isCurved,
            direction,
            length: isCurved ? 10.1 : 10,
            pathPoints,
            profile,
            ...boundaries,
        };
    });
}

function expectValidTriangulation(points: readonly RoadPoint[]): void {
    expect(points.length).toBeGreaterThanOrEqual(3);
    expect(Math.abs(calculatePolygonSignedArea(points))).toBeGreaterThan(0);
    const indices: readonly number[] = triangulateRoadPolygon(points);
    expect(indices).toHaveLength((points.length - 2) * 3);
    expect(
        indices.some((_, index) => {
            if (index % 3 !== 0) {
                return false;
            }

            return isPointInsideTriangle(
                NODE_POINT,
                points[indices[index]],
                points[indices[index + 1]],
                points[indices[index + 2]],
            );
        }),
    ).toBe(true);
}

function offsetPoint(
    point: RoadPoint,
    normal: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + normal.x * distance,
        z: point.z + normal.z * distance,
    };
}

function arePointsEqual(first: RoadPoint, second: RoadPoint): boolean {
    return (
        Math.abs(first.x - second.x) < 0.000001 &&
        Math.abs(first.z - second.z) < 0.000001
    );
}

function createApproach(
    segmentId: string,
    profile: RoadProfileDefinition,
    angle: number,
    length: number,
): IncidentRoad {
    const direction: RoadPoint = { x: Math.cos(angle), z: Math.sin(angle) };

    return {
        ...getOrientedRoadBoundaryOffsets(profile, true),
        direction,
        isCurve: false,
        length,
        pathPoints: [
            NODE_POINT,
            { x: direction.x * length, z: direction.z * length },
        ],
        profile,
        segmentId,
    };
}

function getDistance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
}

function getTurnDegrees(first: RoadPoint, second: RoadPoint): number {
    return (
        (Math.abs(
            Math.atan2(
                first.x * second.z - first.z * second.x,
                first.x * second.x + first.z * second.z,
            ),
        ) *
            180) /
        Math.PI
    );
}
