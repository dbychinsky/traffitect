import { describe, expect, it } from 'vitest';
import {
    getRoadProfileDescriptor,
    type RoadPoint,
    type RoadProfileDefinition,
} from '#/roads/model';
import {
    createJunctionGeometryFromIncidentRoads,
    getOrientedRoadBoundaryOffsets,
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
                offsetPoint(centrePoint, leftNormal, -road.leftBoundaryOffset),
                offsetPoint(centrePoint, leftNormal, -road.rightBoundaryOffset),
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
