import { describe, expect, it } from 'vitest';
import {
    calculateRoadPathLength,
    calculatePathOffsetPoint,
    createCurvedRoadPath,
    createRoadCurveGuide,
    createRoadRenderLayout,
    createRoundedRoadPath,
    FOUR_LANE_ROAD_WIDTH,
    ROAD_WIDTH,
    triangulateRoadPolygon,
} from './roadGeometry';
import {
    addCurvedRoadSegment,
    createRoadNetwork,
    insertRoadSegment,
    type AddRoadSegmentResult,
    type InsertRoadSegmentResult,
    type RoadNetwork,
} from './network';
import { getRoadWidth, type RoadPoint, type RoadProfile } from './model';

describe('createRoundedRoadPath', () => {
    it('replaces a 90-degree corner with a rounded path', () => {
        const path = createRoundedRoadPath([
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            { x: 10, z: 10 },
        ]);

        expect(path).toHaveLength(11);
        expect(path[0]).toEqual({ x: 0, z: 0 });
        expect(path.at(-1)).toEqual({ x: 10, z: 10 });
        expect(path[1]).toEqual({ x: 8, z: 0 });
        expect(path.at(-2)!.x).toBeCloseTo(10);
        expect(path.at(-2)!.z).toBeCloseTo(2);
    });
});

describe('calculateRoadPathLength', () => {
    it('sums path sections in scene metres', () => {
        expect(
            calculateRoadPathLength([
                { x: 0, z: 0 },
                { x: 3, z: 4 },
                { x: 3, z: 8 },
            ]),
        ).toBeCloseTo(9);
    });
});

describe('triangulateRoadPolygon', () => {
    it('triangulates a concave road-surface contour without a centre fan', () => {
        const indices: readonly number[] = triangulateRoadPolygon([
            { x: 0, z: 0 },
            { x: 3, z: 0 },
            { x: 3, z: 1 },
            { x: 1, z: 1 },
            { x: 1, z: 3 },
            { x: 0, z: 3 },
        ]);

        expect(indices).toHaveLength(12);
        expect(indices.every((index) => index >= 0 && index < 6)).toBe(true);
        expect(new Set(indices)).toEqual(new Set([0, 1, 2, 3, 4, 5]));
    });
});

describe('createCurvedRoadPath', () => {
    it('creates a smooth path through the control point', () => {
        const path = createCurvedRoadPath([
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            { x: 10, z: 10 },
        ]);

        expect(path).toHaveLength(17);
        expect(path[0]).toEqual({ x: 0, z: 0 });
        expect(path.at(-1)).toEqual({ x: 10, z: 10 });
        expect(path[8]).toEqual({ x: 7.5, z: 2.5 });
    });
});

describe('createRoadCurveGuide', () => {
    it('reports the angle between the control trajectory and endpoint', () => {
        const guide = createRoadCurveGuide(
            [
                { x: 0, z: 0 },
                { x: 5, z: 0 },
            ],
            { x: 5, z: 5 },
        );

        expect(guide?.angleDegrees).toBe(90);
    });
});

describe('createRoadRenderLayout', () => {
    it.each([
        'two-lane',
        'four-lane',
        'one-way-one-lane',
        'one-way-two-lane',
        'one-way-four-lane',
    ] as const)(
        'matches both edges of a %s curve connector to the retained road sections',
        (profile) => {
            const network: RoadNetwork = {
                nodes: [
                    { id: 'a', point: { x: -8, z: 0 } },
                    { id: 'j', point: { x: 0, z: 0 } },
                    { id: 'b', point: { x: 6, z: 6 } },
                ],
                segments: [
                    {
                        id: 's',
                        startNodeId: 'a',
                        endNodeId: 'j',
                        profile: 'four-lane',
                    },
                    {
                        id: 'c',
                        startNodeId: 'j',
                        endNodeId: 'b',
                        profile,
                        controlPoint: { x: 0, z: 4 },
                    },
                ],
            };
            for (const reversed of [false, true]) {
                const layout = createRoadRenderLayout(
                    reversed
                        ? {
                              ...network,
                              segments: network.segments.map((s) => ({
                                  ...s,
                                  startNodeId: s.endNodeId,
                                  endNodeId: s.startNodeId,
                              })),
                          }
                        : network,
                );
                const connector = layout.junctions[0].pathPoints!;
                for (let index = 0; index < 2; index += 1) {
                    const section = layout.sections[index];
                    const sectionIndex =
                        (index === 0) !== reversed
                            ? section.pathPoints.length - 1
                            : 0;
                    const joinIndex = index === 0 ? 0 : connector.length - 1;
                    expect(connector[joinIndex].x).toBeCloseTo(
                        section.pathPoints[sectionIndex].x,
                        8,
                    );
                    expect(connector[joinIndex].z).toBeCloseTo(
                        section.pathPoints[sectionIndex].z,
                        8,
                    );
                    const halfWidth = getRoadWidth(section.profile) / 2;
                    const roadEdges = [-halfWidth, halfWidth].map((offset) =>
                        calculatePathOffsetPoint(
                            section.pathPoints,
                            sectionIndex,
                            offset,
                        ),
                    );
                    for (const offset of [-halfWidth, halfWidth]) {
                        const edge = calculatePathOffsetPoint(
                            connector,
                            joinIndex,
                            offset,
                        );
                        expect(
                            Math.min(
                                ...roadEdges.map((p) =>
                                    Math.hypot(p.x - edge.x, p.z - edge.z),
                                ),
                            ),
                        ).toBeLessThan(1e-8);
                    }
                }
            }
        },
    );

    it('covers actual trimmed curve boundaries at closely spaced mixed-width junctions', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'a', point: { x: 0, z: 0 } },
                { id: 'b', point: { x: 1.6, z: 0 } },
                { id: 'n', point: { x: 0, z: 5 } },
                { id: 's', point: { x: 0, z: -5 } },
                { id: 'e', point: { x: 5, z: 5 } },
                { id: 'w', point: { x: 5, z: -5 } },
            ],
            segments: [
                {
                    id: 'curve',
                    startNodeId: 'a',
                    endNodeId: 'b',
                    profile: 'four-lane',
                    controlPoint: { x: 0.8, z: 1.5 },
                },
                ...(['n', 's', 'e', 'w'] as const).map((id) => ({
                    id,
                    startNodeId: id,
                    endNodeId: id === 'n' || id === 's' ? 'a' : 'b',
                    profile: 'two-lane' as RoadProfile,
                })),
            ],
        };
        const layout = createRoadRenderLayout(network);
        for (const junction of layout.junctions) {
            for (const segment of network.segments) {
                if (
                    segment.startNodeId !== junction.nodeId &&
                    segment.endNodeId !== junction.nodeId
                ) {
                    continue;
                }
                const section = layout.sections.find(
                    (s) => s.id === segment.id,
                )!;
                const index =
                    segment.startNodeId === junction.nodeId
                        ? 0
                        : section.pathPoints.length - 1;
                for (const offset of [
                    -getRoadWidth(segment.profile) / 2,
                    getRoadWidth(segment.profile) / 2,
                ]) {
                    const edge = calculatePathOffsetPoint(
                        section.pathPoints,
                        index,
                        offset,
                    );
                    expect(isInsideConvexContour(edge, junction.points)).toBe(
                        true,
                    );
                }
            }
        }
    });
    it('creates a smooth path without a triangular edge for a road corner', () => {
        const firstRoad = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 0, z: 0 },
            ),
        );
        const cornerNodeId: string = firstRoad.network.nodes[1].id;
        const cornerRoad = expectInsertionSuccess(
            insertRoadSegment(
                firstRoad.network,
                cornerNodeId,
                { x: 0, z: 0 },
                null,
                { x: 0, z: 5 },
            ),
        );
        const layout = createRoadRenderLayout(cornerRoad.network);

        expect(layout.junctions).toHaveLength(1);
        expect(layout.junctions[0].points).toEqual([]);
        expect(layout.junctions[0].pathPoints).toHaveLength(11);
        expect(layout.junctions[0].pathPoints?.[0].x).toBeCloseTo(-2.12);
        expect(layout.junctions[0].pathPoints?.[0].z).toBeCloseTo(0);
        expect(layout.junctions[0].pathPoints?.at(-1)?.x).toBeCloseTo(0);
        expect(layout.junctions[0].pathPoints?.at(-1)?.z).toBeCloseTo(2.12);
        expect(layout.junctions[0].pathProfiles).toEqual([
            'two-lane',
            'two-lane',
        ]);
        expect(layout.sections).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ hasEndCurvedJunction: true }),
                expect.objectContaining({ hasStartCurvedJunction: true }),
            ]),
        );
    });

    it('creates a centred width transition for collinear road profiles', () => {
        const narrowRoad = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -8, z: 0 },
                null,
                { x: 0, z: 0 },
                'two-lane',
            ),
        );
        const connectionNodeId: string = narrowRoad.network.nodes[1].id;
        const connectedRoad = expectInsertionSuccess(
            insertRoadSegment(
                narrowRoad.network,
                connectionNodeId,
                { x: 0, z: 0 },
                null,
                { x: 8, z: 0 },
                'four-lane',
            ),
        );
        const layout = createRoadRenderLayout(connectedRoad.network);

        expect(layout.junctions).toHaveLength(1);
        expect(layout.junctions[0].pathProfiles).toEqual([
            'two-lane',
            'four-lane',
        ]);
        expect(layout.junctions[0].pathPoints).toEqual([
            { x: -3.12, z: 0 },
            { x: 0, z: 0 },
            { x: 3.12, z: 0 },
        ]);
        expect(layout.sections[0].endPoint).toEqual({ x: -3, z: 0 });
        expect(layout.sections[1].startPoint).toEqual({ x: 3, z: 0 });
    });

    it('joins a curved road to a straight road through a shared endpoint node', () => {
        const straightRoad = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 0, z: 0 },
                'four-lane',
            ),
        );
        const connectionNodeId: string = straightRoad.network.nodes[1].id;
        const curvedRoad = expectAddSuccess(
            addCurvedRoadSegment(
                straightRoad.network,
                connectionNodeId,
                { x: 0, z: 0 },
                { x: 0, z: 3 },
                null,
                { x: 5, z: 3 },
                'two-lane',
            ),
        );
        const layout = createRoadRenderLayout(curvedRoad.network);

        expect(layout.junctions).toHaveLength(1);
        expect(layout.junctions[0].pathProfiles).toEqual([
            'four-lane',
            'two-lane',
        ]);
        expect(
            layout.sections.some((section) => section.pathPoints.length > 2),
        ).toBe(true);
    });

    it('creates a width transition along an angled connection', () => {
        const narrowRoad = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -8, z: 0 },
                null,
                { x: 0, z: 0 },
                'two-lane',
            ),
        );
        const connectionNodeId: string = narrowRoad.network.nodes[1].id;
        const connectedRoad = expectInsertionSuccess(
            insertRoadSegment(
                narrowRoad.network,
                connectionNodeId,
                { x: 0, z: 0 },
                null,
                { x: 6, z: 4 },
                'four-lane',
            ),
        );
        const layout = createRoadRenderLayout(connectedRoad.network);

        expect(layout.junctions).toHaveLength(1);
        expect(layout.junctions[0].pathProfiles).toEqual([
            'two-lane',
            'four-lane',
        ]);
        expect(layout.junctions[0].pathPoints).toHaveLength(11);
        expect(layout.junctions[0].pathPoints?.[0].x).toBeCloseTo(-3.004);
        expect(layout.junctions[0].pathPoints?.[0].z).toBeCloseTo(0);
        expect(layout.junctions[0].pathPoints?.at(-1)?.x).toBeCloseTo(2.5);
        expect(layout.junctions[0].pathPoints?.at(-1)?.z).toBeCloseTo(1.667);
    });

    it('creates one shared polygon and trimmed sections for an X intersection', () => {
        const horizontalRoad = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 5, z: 0 },
            ),
        );
        const intersection = expectInsertionSuccess(
            insertRoadSegment(
                horizontalRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
            ),
        );
        const layout = createRoadRenderLayout(intersection.network);

        expect(layout.sections).toHaveLength(4);
        expect(layout.junctions).toHaveLength(1);
        expect(layout.junctions[0].points).toHaveLength(4);
        expect(layout.junctions[0].pathPoints).toBeNull();
        expect(layout.junctions[0].points).toEqual(
            expect.arrayContaining([
                { x: ROAD_WIDTH / 2, z: ROAD_WIDTH / 2 },
                { x: -ROAD_WIDTH / 2, z: -ROAD_WIDTH / 2 },
            ]),
        );
        expect(
            layout.sections.every(
                (section) => section.hasStartCap !== section.hasEndCap,
            ),
        ).toBe(true);
    });

    it('uses each segment profile for a mixed-width X intersection', () => {
        const wideRoad = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 5, z: 0 },
                'four-lane',
            ),
        );
        const intersection = expectInsertionSuccess(
            insertRoadSegment(
                wideRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
                'two-lane',
            ),
        );
        const layout = createRoadRenderLayout(intersection.network);

        expect(
            layout.sections.filter(
                (section) => section.profile === 'four-lane',
            ),
        ).toHaveLength(2);
        expect(layout.junctions[0].profile).toBe('four-lane');
        expect(layout.junctions[0].points).toEqual(
            expect.arrayContaining([
                {
                    x: FOUR_LANE_ROAD_WIDTH / 2,
                    z: FOUR_LANE_ROAD_WIDTH / 2,
                },
            ]),
        );
    });

    it('creates a finite shared contour for a reversed mixed-width T intersection', () => {
        const wideRoad = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: 5, z: 0 },
                null,
                { x: -5, z: 0 },
                'four-lane',
            ),
        );
        const intersection = expectInsertionSuccess(
            insertRoadSegment(
                wideRoad.network,
                null,
                { x: 0, z: 0 },
                null,
                { x: 0, z: 5 },
                'two-lane',
            ),
        );
        const layout = createRoadRenderLayout(intersection.network);

        expect(layout.junctions).toHaveLength(1);
        expect(layout.junctions[0].points).toEqual([
            { x: -1.25, z: -1.25 },
            { x: 1.25, z: -1.25 },
            { x: 1.25, z: 1.25 },
            { x: -1.25, z: 1.25 },
        ]);
        expect(
            layout.junctions[0].points.every(
                (point) => Number.isFinite(point.x) && Number.isFinite(point.z),
            ),
        ).toBe(true);
    });
});

describe('calculatePathOffsetPoint', () => {
    it('bounds the miter at a near reversal and keeps repeated points finite', () => {
        for (const points of [
            [
                { x: 0, z: 0 },
                { x: 1, z: 0 },
                { x: 0, z: 0.001 },
            ],
            [
                { x: 1, z: 0 },
                { x: 1, z: 0 },
                { x: 1, z: 0 },
            ],
        ]) {
            const offset = calculatePathOffsetPoint(points, 1, 1.25);
            expect(Math.hypot(offset.x - 1, offset.z)).toBeLessThanOrEqual(
                2.5 + 1e-8,
            );
        }
    });
});

function isInsideConvexContour(
    point: RoadPoint,
    contour: readonly RoadPoint[],
): boolean {
    return contour.every((start, index) => {
        const end = contour[(index + 1) % contour.length];
        return (
            (end.x - start.x) * (point.z - start.z) -
                (end.z - start.z) * (point.x - start.x) >=
            -1e-8
        );
    });
}

function expectInsertionSuccess(
    result: InsertRoadSegmentResult,
): Extract<InsertRoadSegmentResult, { readonly success: true }> {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(`Expected successful insertion, got ${result.error}`);
    }

    return result;
}

function expectAddSuccess(
    result: AddRoadSegmentResult,
): Extract<AddRoadSegmentResult, { readonly success: true }> {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(`Expected successful insertion, got ${result.error}`);
    }

    return result;
}
