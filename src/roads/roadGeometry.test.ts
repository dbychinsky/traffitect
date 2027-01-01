import { describe, expect, it } from 'vitest';
import {
    calculatePathOffsetPoint,
    createCurvedRoadPath,
    createRoadCurveGuide,
    createRoadRenderLayout,
    createRoundedRoadPath,
    FOUR_LANE_ROAD_WIDTH,
    TWO_LANE_ROAD_WIDTH,
    triangulateRoadPolygon,
    type RoadCurveGuide,
    type RoadRenderLayout,
    type RoadRenderSection,
} from '#/roads/roadGeometry';
import { ACUTE_EDITOR_JUNCTION_NETWORK } from '#/roads/acuteJunction.fixture';
import {
    ACUTE_T_JUNCTION_NETWORK,
    MIXED_WIDTH_T_JUNCTION_NETWORK,
    PERPENDICULAR_T_JUNCTION_NETWORK,
    SHALLOW_Y_JUNCTION_NETWORK,
} from '#/roads/junctionRounding.fixture';
import {
    addCurvedRoadSegment,
    createRoadNetwork,
    insertRoadSegment,
    type AddRoadSegmentResult,
    type InsertRoadSegmentResult,
    type RoadNetwork,
} from '#/roads/network';
import {
    getRoadWidth,
    isOneWayRoadProfile,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

type AddedRoadSegment = Extract<
    AddRoadSegmentResult,
    { readonly success: true }
>;
type InsertedRoadSegment = Extract<
    InsertRoadSegmentResult,
    { readonly success: true }
>;

describe('createRoundedRoadPath', () => {
    it('replaces a 90-degree corner with a rounded path', () => {
        const path: readonly RoadPoint[] = createRoundedRoadPath([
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
        const path: readonly RoadPoint[] = createCurvedRoadPath([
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
        const guide: RoadCurveGuide | null = createRoadCurveGuide(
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
                const layout: RoadRenderLayout = createRoadRenderLayout(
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
                const connector: readonly RoadPoint[] =
                    layout.junctions[0].pathPoints!;
                for (let index: number = 0; index < 2; index += 1) {
                    const section: RoadRenderSection = layout.sections[index];
                    const sectionIndex: number =
                        (index === 0) !== reversed
                            ? section.pathPoints.length - 1
                            : 0;
                    // The connector follows the direction of a one-way road.
                    const joinIndex: number =
                        (index === 0) !==
                        (reversed && isOneWayRoadProfile(profile))
                            ? 0
                            : connector.length - 1;
                    expect(connector[joinIndex].x).toBeCloseTo(
                        section.pathPoints[sectionIndex].x,
                        8,
                    );
                    expect(connector[joinIndex].z).toBeCloseTo(
                        section.pathPoints[sectionIndex].z,
                        8,
                    );
                    const halfWidth: number = getRoadWidth(section.profile) / 2;
                    const roadEdges: RoadPoint[] = [-halfWidth, halfWidth].map(
                        (offset) =>
                            calculatePathOffsetPoint(
                                section.pathPoints,
                                sectionIndex,
                                offset,
                            ),
                    );
                    for (const offset of [-halfWidth, halfWidth]) {
                        const edge: RoadPoint = calculatePathOffsetPoint(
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
        const layout: RoadRenderLayout = createRoadRenderLayout(network);
        for (const junction of layout.junctions) {
            for (const segment of network.segments) {
                if (
                    segment.startNodeId !== junction.nodeId &&
                    segment.endNodeId !== junction.nodeId
                ) {
                    continue;
                }
                const section: RoadRenderSection = layout.sections.find(
                    (s) => s.id === segment.id,
                )!;
                const index: number =
                    segment.startNodeId === junction.nodeId
                        ? 0
                        : section.pathPoints.length - 1;
                for (const offset of [
                    -getRoadWidth(segment.profile) / 2,
                    getRoadWidth(segment.profile) / 2,
                ]) {
                    const edge: RoadPoint = calculatePathOffsetPoint(
                        section.pathPoints,
                        index,
                        offset,
                    );
                    expect(isInsidePolygon(edge, junction.points)).toBe(true);
                }
            }
        }
    });
    it('creates a smooth path without a triangular edge for a road corner', () => {
        const firstRoad: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 0, z: 0 },
            ),
        );
        const cornerNodeId: string = firstRoad.network.nodes[1].id;
        const cornerRoad: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                firstRoad.network,
                cornerNodeId,
                { x: 0, z: 0 },
                null,
                { x: 0, z: 5 },
            ),
        );
        const layout: RoadRenderLayout = createRoadRenderLayout(
            cornerRoad.network,
        );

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
        const narrowRoad: InsertedRoadSegment = expectInsertionSuccess(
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
        const connectedRoad: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                narrowRoad.network,
                connectionNodeId,
                { x: 0, z: 0 },
                null,
                { x: 8, z: 0 },
                'four-lane',
            ),
        );
        const layout: RoadRenderLayout = createRoadRenderLayout(
            connectedRoad.network,
        );

        expect(layout.junctions).toHaveLength(1);
        expect(layout.junctions[0].pathProfiles).toEqual([
            'two-lane',
            'four-lane',
        ]);
        // The narrow road holds the transition, and the wide road keeps its width.
        const pathPoints = layout.junctions[0].pathPoints!;
        expect(pathPoints.every(({ z }) => z === 0)).toBe(true);
        expect(pathPoints[0].x).toBeCloseTo(-7.12);
        expect(pathPoints.at(-1)!.x).toBeCloseTo(0.12);
        expect(layout.sections[0].endPoint.x).toBeCloseTo(-7);
        expect(layout.sections[1].startPoint).toEqual({ x: 0, z: 0 });
    });

    it('joins a curved road to a straight road through a shared endpoint node', () => {
        const straightRoad: InsertedRoadSegment = expectInsertionSuccess(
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
        const curvedRoad: AddedRoadSegment = expectAddSuccess(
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
        const layout: RoadRenderLayout = createRoadRenderLayout(
            curvedRoad.network,
        );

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
        const narrowRoad: InsertedRoadSegment = expectInsertionSuccess(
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
        const connectedRoad: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                narrowRoad.network,
                connectionNodeId,
                { x: 0, z: 0 },
                null,
                { x: 6, z: 4 },
                'four-lane',
            ),
        );
        const layout: RoadRenderLayout = createRoadRenderLayout(
            connectedRoad.network,
        );

        expect(layout.junctions).toHaveLength(1);
        expect(layout.junctions[0].pathProfiles).toEqual([
            'two-lane',
            'four-lane',
        ]);
        const pathPoints = layout.junctions[0].pathPoints!;
        expect(pathPoints[0].x).toBeCloseTo(-7.12);
        expect(pathPoints[0].z).toBeCloseTo(0);
        // Behind the round corner, the join follows the second road.
        const end: RoadPoint = pathPoints.at(-1)!;
        expect(end.x).toBeGreaterThan(0);
        expect(end.z / end.x).toBeCloseTo(4 / 6);
    });

    it('creates one shared polygon and trimmed sections for an X intersection', () => {
        const horizontalRoad: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 5, z: 0 },
            ),
        );
        const intersection: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                horizontalRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
            ),
        );
        const layout: RoadRenderLayout = createRoadRenderLayout(
            intersection.network,
        );

        expect(layout.sections).toHaveLength(4);
        expect(layout.junctions).toHaveLength(1);
        expect(layout.junctions[0].points.length).toBeGreaterThan(4);
        expect(layout.junctions[0].pathPoints).toBeNull();
        expect(
            layout.junctions[0].boundarySegments.filter(
                (segment) => segment.kind === 'arc',
            ),
        ).toHaveLength(4);
        expect(isValidContour(layout.junctions[0].points)).toBe(true);
        expect(
            layout.sections.every((section) => {
                return (
                    section.hasStartCap !== section.hasEndCap &&
                    section.hasStartCap === !section.hasStartJunction &&
                    section.hasEndCap === !section.hasEndJunction
                );
            }),
        ).toBe(true);
    });

    it('compacts a cluster of nearby four-lane junctions', () => {
        const outerNodes: readonly {
            readonly id: string;
            readonly point: RoadPoint;
        }[] = [
            { id: 'north', point: { x: 0, z: 5 } },
            { id: 'east', point: { x: 5, z: 0 } },
            { id: 'south', point: { x: 0, z: -5 } },
            { id: 'west', point: { x: -5, z: 0 } },
        ];
        const nodes: {
            id: string;
            point: RoadPoint;
        }[] = [{ id: 'junction', point: { x: 0, z: 0 } }];
        const segments: {
            endNodeId: string;
            id: string;
            profile: 'four-lane' | 'two-lane';
            startNodeId: string;
        }[] = [];

        for (const [outerIndex, outerNode] of outerNodes.entries()) {
            nodes.push(outerNode);
            segments.push({
                endNodeId: outerNode.id,
                id: `main-${outerNode.id}`,
                profile: 'four-lane',
                startNodeId: 'junction',
            });

            for (
                let branchIndex: number = 0;
                branchIndex < 3;
                branchIndex += 1
            ) {
                const angle: number =
                    (outerIndex * Math.PI) / 2 +
                    ((branchIndex - 1) * Math.PI) / 4;
                const branchId: string = `${outerNode.id}-branch-${branchIndex}`;

                nodes.push({
                    id: branchId,
                    point: {
                        x: outerNode.point.x + Math.cos(angle) * 8,
                        z: outerNode.point.z + Math.sin(angle) * 8,
                    },
                });
                segments.push({
                    endNodeId: branchId,
                    id: `branch-${branchId}`,
                    profile: 'two-lane',
                    startNodeId: outerNode.id,
                });
            }
        }

        const layout: RoadRenderLayout = createRoadRenderLayout({
            nodes,
            segments,
        });
        const junction = layout.junctions.find(
            (candidate) => candidate.nodeId === 'junction',
        );

        expect(junction).toBeDefined();
        expect(
            Math.max(
                ...(junction?.points ?? []).map((point) =>
                    Math.hypot(point.x, point.z),
                ),
            ),
        ).toBeLessThan(1.7);
    });

    it('uses each segment profile for a mixed-width X intersection', () => {
        const wideRoad: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 5, z: 0 },
                'four-lane',
            ),
        );
        const intersection: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                wideRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
                'two-lane',
            ),
        );
        const layout: RoadRenderLayout = createRoadRenderLayout(
            intersection.network,
        );

        expect(
            layout.sections.filter(
                (section) => section.profile === 'four-lane',
            ),
        ).toHaveLength(2);
        expect(layout.junctions[0].profile).toBe('four-lane');

        const points: readonly RoadPoint[] = layout.junctions[0].points;
        const cornerRadius: number = TWO_LANE_ROAD_WIDTH * 0.4;
        const fourLaneMouth: number = Math.max(
            ...points.map(({ x }) => Math.abs(x)),
        );
        const twoLaneMouth: number = Math.max(
            ...points.map(({ z }) => Math.abs(z)),
        );

        // The four-lane road only clears the narrow crossing road and its
        // corner returns instead of half of its own width.
        expect(fourLaneMouth).toBeCloseTo(
            TWO_LANE_ROAD_WIDTH / 2 + cornerRadius,
        );
        expect(fourLaneMouth).toBeLessThan(FOUR_LANE_ROAD_WIDTH / 2);
        expect(twoLaneMouth).toBeCloseTo(
            FOUR_LANE_ROAD_WIDTH / 2 + cornerRadius,
        );
    });

    it('keeps a wide road junction short where only a narrow one-way road joins it', () => {
        const wideRoad: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 5, z: 0 },
                'four-lane',
            ),
        );
        const branch: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                wideRoad.network,
                null,
                { x: 0, z: 0 },
                null,
                { x: 0, z: 5 },
                'one-way-one-lane',
            ),
        );
        const layout: RoadRenderLayout = createRoadRenderLayout(branch.network);
        const junction = layout.junctions.find(
            ({ pathPoints }) => pathPoints === null,
        );
        const mouthHalfLength: number = Math.max(
            ...(junction?.points ?? []).map(({ x }) => Math.abs(x)),
        );

        expect(
            junction?.boundarySegments.some(({ kind }) => kind === 'arc'),
        ).toBe(true);
        expect(mouthHalfLength).toBeLessThan(FOUR_LANE_ROAD_WIDTH / 2);
    });

    it('creates a finite shared contour for a reversed mixed-width T intersection', () => {
        const wideRoad: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: 5, z: 0 },
                null,
                { x: -5, z: 0 },
                'four-lane',
            ),
        );
        const intersection: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                wideRoad.network,
                null,
                { x: 0, z: 0 },
                null,
                { x: 0, z: 5 },
                'two-lane',
            ),
        );
        const layout: RoadRenderLayout = createRoadRenderLayout(
            intersection.network,
        );

        expect(layout.junctions).toHaveLength(1);
        expect(isValidContour(layout.junctions[0].points)).toBe(true);
        expectSectionBoundariesMeetJunction(layout, intersection.network);
    });

    it('creates deterministic, non-degenerate contours for the editor acute junction', () => {
        const firstLayout: RoadRenderLayout = createRoadRenderLayout(
            ACUTE_EDITOR_JUNCTION_NETWORK,
        );
        const secondLayout: RoadRenderLayout = createRoadRenderLayout(
            ACUTE_EDITOR_JUNCTION_NETWORK,
        );

        expect(secondLayout).toEqual(firstLayout);
        expect(firstLayout.junctions).toHaveLength(3);
        for (const junction of firstLayout.junctions) {
            expect(isValidContour(junction.points)).toBe(true);
            expect(
                junction.boundarySegments.every(
                    (segment) => segment.kind !== 'line',
                ),
            ).toBe(false);
        }
        expect(
            firstLayout.junctions.every((junction) =>
                junction.boundarySegments.some(
                    (segment) => segment.kind === 'bezier',
                ),
            ),
        ).toBe(true);
        expectSectionBoundariesMeetJunction(
            firstLayout,
            ACUTE_EDITOR_JUNCTION_NETWORK,
        );
        expectBoundaryReturnsToStayOnOneSide(firstLayout);
    });

    it('creates two tangent corner returns for a perpendicular T junction', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            PERPENDICULAR_T_JUNCTION_NETWORK,
        );
        const junction = layout.junctions[0];
        const cornerReturns = junction.boundarySegments.filter(
            (segment) => segment.kind === 'arc',
        );

        expect(cornerReturns).toHaveLength(2);
        expect(isValidContour(junction.points)).toBe(true);
        expect(
            cornerReturns.every((segment) =>
                isTangentCircularArc(
                    segment.start,
                    segment.end,
                    segment.center,
                    segment.startTangent,
                    segment.endTangent,
                ),
            ),
        ).toBe(true);
        expectSectionBoundariesMeetJunction(
            layout,
            PERPENDICULAR_T_JUNCTION_NETWORK,
        );
    });

    it.each([
        ['acute T junction', ACUTE_T_JUNCTION_NETWORK],
        ['shallow Y junction', SHALLOW_Y_JUNCTION_NETWORK],
        ['mixed-width T junction', MIXED_WIDTH_T_JUNCTION_NETWORK],
    ] as const)(
        'creates bounded deterministic rounded geometry for a %s',
        (_, network: RoadNetwork) => {
            const firstLayout: RoadRenderLayout =
                createRoadRenderLayout(network);
            const secondLayout: RoadRenderLayout =
                createRoadRenderLayout(network);
            const junction = firstLayout.junctions[0];

            expect(secondLayout).toEqual(firstLayout);
            expect(isValidContour(junction.points)).toBe(true);
            expect(junction.boundarySegments.length).toBeGreaterThan(0);
            expectSectionBoundariesMeetJunction(firstLayout, network);
        },
    );

    it.each([25, 45, 60, 90, 135])(
        'creates a valid bounded contour for a %i-degree T-junction approach',
        (angleDegrees: number) => {
            const network: RoadNetwork =
                createAngledTJunctionNetwork(angleDegrees);
            const layout: RoadRenderLayout = createRoadRenderLayout(network);
            const junction = layout.junctions[0];

            expect(isValidContour(junction.points)).toBe(true);
            expect(junction.points.length).toBeGreaterThanOrEqual(3);
            expectSectionBoundariesMeetJunction(layout, network);
            expect(network.nodes).toEqual(
                createAngledTJunctionNetwork(angleDegrees).nodes,
            );
        },
    );

    it('keeps the rounded boundary stable when road construction direction is reversed', () => {
        const reversedNetwork: RoadNetwork = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            segments: PERPENDICULAR_T_JUNCTION_NETWORK.segments.map(
                (segment) => ({
                    ...segment,
                    startNodeId: segment.endNodeId,
                    endNodeId: segment.startNodeId,
                }),
            ),
        };
        const forwardLayout: RoadRenderLayout = createRoadRenderLayout(
            PERPENDICULAR_T_JUNCTION_NETWORK,
        );
        const reversedLayout: RoadRenderLayout =
            createRoadRenderLayout(reversedNetwork);

        expect(reversedLayout.junctions[0]).toEqual(forwardLayout.junctions[0]);
        expectSectionBoundariesMeetJunction(reversedLayout, reversedNetwork);
    });
});

function expectBoundaryReturnsToStayOnOneSide(layout: RoadRenderLayout): void {
    for (const junction of layout.junctions) {
        for (const segment of junction.boundarySegments) {
            if (segment.kind !== 'bezier') {
                continue;
            }

            const chord: RoadPoint = {
                x: segment.end.x - segment.start.x,
                z: segment.end.z - segment.start.z,
            };
            const startTangent: RoadPoint = {
                x: segment.control1.x - segment.start.x,
                z: segment.control1.z - segment.start.z,
            };
            const startSide: number = triangleCrossProduct(
                { x: 0, z: 0 },
                chord,
                startTangent,
            );
            const sampleSides: readonly number[] = sampleBezier(
                segment.start,
                segment.control1,
                segment.control2,
                segment.end,
            ).map((point) =>
                triangleCrossProduct({ x: 0, z: 0 }, chord, {
                    x: point.x - segment.start.x,
                    z: point.z - segment.start.z,
                }),
            );

            expect(
                sampleSides.every((side) =>
                    startSide >= 0 ? side >= -1e-8 : side <= 1e-8,
                ),
            ).toBe(true);
        }
    }
}

function sampleBezier(
    start: RoadPoint,
    control1: RoadPoint,
    control2: RoadPoint,
    end: RoadPoint,
): readonly RoadPoint[] {
    return Array.from({ length: 7 }, (_, index) => {
        const progress: number = (index + 1) / 8;
        const inverseProgress: number = 1 - progress;

        return {
            x:
                inverseProgress ** 3 * start.x +
                3 * inverseProgress ** 2 * progress * control1.x +
                3 * inverseProgress * progress ** 2 * control2.x +
                progress ** 3 * end.x,
            z:
                inverseProgress ** 3 * start.z +
                3 * inverseProgress ** 2 * progress * control1.z +
                3 * inverseProgress * progress ** 2 * control2.z +
                progress ** 3 * end.z,
        };
    });
}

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
            const offset: RoadPoint = calculatePathOffsetPoint(points, 1, 1.25);
            expect(Math.hypot(offset.x - 1, offset.z)).toBeLessThanOrEqual(
                2.5 + 1e-8,
            );
        }
    });
});

function isInsidePolygon(
    point: RoadPoint,
    contour: readonly RoadPoint[],
): boolean {
    const triangleIndices: readonly number[] = triangulateRoadPolygon(contour);

    return triangleIndices.some((_, index) => {
        if (index % 3 !== 0) {
            return false;
        }

        return isInsideTriangle(
            point,
            contour[triangleIndices[index]],
            contour[triangleIndices[index + 1]],
            contour[triangleIndices[index + 2]],
        );
    });
}

function isValidContour(points: readonly RoadPoint[]): boolean {
    const triangleIndices: readonly number[] = triangulateRoadPolygon(points);

    return (
        points.length >= 3 &&
        points.every(
            (point) => Number.isFinite(point.x) && Number.isFinite(point.z),
        ) &&
        !hasSelfIntersection(points) &&
        triangleIndices.length === (points.length - 2) * 3 &&
        triangleIndices.every((_, index) => {
            if (index % 3 !== 0) {
                return true;
            }

            return (
                Math.abs(
                    triangleCrossProduct(
                        points[triangleIndices[index]],
                        points[triangleIndices[index + 1]],
                        points[triangleIndices[index + 2]],
                    ),
                ) > 1e-8
            );
        })
    );
}

function hasSelfIntersection(points: readonly RoadPoint[]): boolean {
    for (
        let firstIndex: number = 0;
        firstIndex < points.length;
        firstIndex += 1
    ) {
        const firstNextIndex: number = (firstIndex + 1) % points.length;

        for (
            let secondIndex: number = firstIndex + 1;
            secondIndex < points.length;
            secondIndex += 1
        ) {
            const secondNextIndex: number = (secondIndex + 1) % points.length;

            if (
                firstNextIndex === secondIndex ||
                secondNextIndex === firstIndex
            ) {
                continue;
            }

            if (
                isLineSegmentIntersecting(
                    points[firstIndex],
                    points[firstNextIndex],
                    points[secondIndex],
                    points[secondNextIndex],
                )
            ) {
                return true;
            }
        }
    }

    return false;
}

function isLineSegmentIntersecting(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): boolean {
    const firstDirection: RoadPoint = {
        x: firstEnd.x - firstStart.x,
        z: firstEnd.z - firstStart.z,
    };
    const secondDirection: RoadPoint = {
        x: secondEnd.x - secondStart.x,
        z: secondEnd.z - secondStart.z,
    };
    const denominator: number =
        firstDirection.x * secondDirection.z -
        firstDirection.z * secondDirection.x;

    if (Math.abs(denominator) <= 1e-8) {
        return false;
    }

    const offset: RoadPoint = {
        x: secondStart.x - firstStart.x,
        z: secondStart.z - firstStart.z,
    };
    const firstProgress: number =
        (offset.x * secondDirection.z - offset.z * secondDirection.x) /
        denominator;
    const secondProgress: number =
        (offset.x * firstDirection.z - offset.z * firstDirection.x) /
        denominator;

    return (
        firstProgress > 1e-8 &&
        firstProgress < 1 - 1e-8 &&
        secondProgress > 1e-8 &&
        secondProgress < 1 - 1e-8
    );
}

function expectSectionBoundariesMeetJunction(
    layout: ReturnType<typeof createRoadRenderLayout>,
    network: RoadNetwork,
): void {
    for (const junction of layout.junctions) {
        for (const segment of network.segments) {
            if (
                segment.startNodeId !== junction.nodeId &&
                segment.endNodeId !== junction.nodeId
            ) {
                continue;
            }

            const section: RoadRenderSection = layout.sections.find(
                (candidate) => candidate.id === segment.id,
            )!;
            const endpointIndex: number =
                segment.startNodeId === junction.nodeId
                    ? 0
                    : section.pathPoints.length - 1;

            for (const offset of [
                -getRoadWidth(segment.profile) / 2,
                getRoadWidth(segment.profile) / 2,
            ]) {
                expect(
                    isInsidePolygon(
                        calculatePathOffsetPoint(
                            section.pathPoints,
                            endpointIndex,
                            offset,
                        ),
                        junction.points,
                    ),
                ).toBe(true);
            }
        }
    }
}

function isInsideTriangle(
    point: RoadPoint,
    first: RoadPoint,
    second: RoadPoint,
    third: RoadPoint,
): boolean {
    const firstCrossProduct: number = triangleCrossProduct(
        point,
        first,
        second,
    );
    const secondCrossProduct: number = triangleCrossProduct(
        point,
        second,
        third,
    );
    const thirdCrossProduct: number = triangleCrossProduct(point, third, first);

    return (
        (firstCrossProduct >= -1e-8 &&
            secondCrossProduct >= -1e-8 &&
            thirdCrossProduct >= -1e-8) ||
        (firstCrossProduct <= 1e-8 &&
            secondCrossProduct <= 1e-8 &&
            thirdCrossProduct <= 1e-8)
    );
}

function triangleCrossProduct(
    origin: RoadPoint,
    first: RoadPoint,
    second: RoadPoint,
): number {
    return (
        (first.x - origin.x) * (second.z - origin.z) -
        (first.z - origin.z) * (second.x - origin.x)
    );
}

function isTangentCircularArc(
    start: RoadPoint,
    end: RoadPoint,
    center: RoadPoint,
    startTangent: RoadPoint,
    endTangent: RoadPoint,
): boolean {
    const startRadius: RoadPoint = {
        x: start.x - center.x,
        z: start.z - center.z,
    };
    const endRadius: RoadPoint = {
        x: end.x - center.x,
        z: end.z - center.z,
    };

    return (
        Math.abs(
            startRadius.x * startTangent.x + startRadius.z * startTangent.z,
        ) < 1e-8 &&
        Math.abs(endRadius.x * endTangent.x + endRadius.z * endTangent.z) <
            1e-8 &&
        Math.abs(
            Math.hypot(startRadius.x, startRadius.z) -
                Math.hypot(endRadius.x, endRadius.z),
        ) < 1e-8
    );
}

function createAngledTJunctionNetwork(angleDegrees: number): RoadNetwork {
    const angleRadians: number = (angleDegrees * Math.PI) / 180;

    return {
        nodes: [
            { id: 'west', point: { x: -12, z: 0 } },
            { id: 'junction', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 12, z: 0 } },
            {
                id: 'branch',
                point: {
                    x: Math.cos(angleRadians) * 12,
                    z: Math.sin(angleRadians) * 12,
                },
            },
        ],
        segments: [
            {
                id: 'west-main',
                startNodeId: 'west',
                endNodeId: 'junction',
                profile: 'two-lane',
            },
            {
                id: 'east-main',
                startNodeId: 'junction',
                endNodeId: 'east',
                profile: 'two-lane',
            },
            {
                id: 'branch',
                startNodeId: 'junction',
                endNodeId: 'branch',
                profile: 'two-lane',
            },
        ],
    };
}

function expectInsertionSuccess(
    result: InsertRoadSegmentResult,
): InsertedRoadSegment {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(`Expected successful insertion, got ${result.error}`);
    }

    return result;
}

function expectAddSuccess(result: AddRoadSegmentResult): AddedRoadSegment {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(`Expected successful insertion, got ${result.error}`);
    }

    return result;
}
