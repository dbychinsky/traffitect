import { getRoadProfileDescriptor } from '#/roads/model';
import { describe, expect, it } from 'vitest';
import {
    addRoadSegment,
    createRoadNetwork,
    insertRoadSegment,
    removeRoadSection,
    type AddRoadSegmentResult,
    type InsertRoadSegmentResult,
    type RemoveRoadSectionResult,
    type RoadNetwork,
} from '#/roads/network';
import {
    calculatePathOffsetPoint,
    createCurvedRoadPath,
    createRoadRenderLayout,
    type RoadJunctionPolygon,
    type RoadRenderLayout,
    type RoadRenderSection,
} from '#/roads/roadGeometry';
import {
    ACUTE_T_JUNCTION_NETWORK,
    ANGLED_CONCAVE_JUNCTION_NETWORK,
    CURVED_JOIN_NEARBY_JUNCTION_NETWORK,
    CURVED_MAIN_DOUBLE_YELLOW_JUNCTION_NETWORK,
    CLOSE_ANGLE_CURVED_SIDE_JUNCTION_NETWORK,
    CLOSE_ANGLE_DOUBLE_SIDE_JUNCTION_NETWORK,
    PERPENDICULAR_T_JUNCTION_NETWORK,
    NEARBY_JUNCTION_EDGE_CLIPPING_NETWORK,
    SHALLOW_Y_JUNCTION_NETWORK,
    SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK,
} from '#/roads/junctionRounding.fixture';
import {
    getRoadWidth,
    HIGHWAY_SHOULDER_WIDTH,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import {
    buildRoadMarkings,
    ROAD_MARKING_JUNCTION_INSET,
    getRoadMarkingDashRanges,
    type DashedRoadLineMarking,
    type DoubleSolidRoadLineMarking,
    type RoadMarking,
    type RoadMarkingLayout,
    type RoadMarkingPath,
    type SolidRoadLineMarking,
    type RoadMarkingDashRange,
    type DirectionalArrowRoadMarking,
} from '#/roads/markings/roadMarkings';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';

type AddedRoadSegment = Extract<
    AddRoadSegmentResult,
    { readonly success: true }
>;
type InsertedRoadSegment = Extract<
    InsertRoadSegmentResult,
    { readonly success: true }
>;
type RemovedRoadSection = Extract<
    RemoveRoadSectionResult,
    { readonly success: true }
>;

describe('buildRoadMarkings', () => {
    it('uses the US standard by default and accepts its explicit ID', () => {
        const layout: RoadRenderLayout = createLayout([
            createSection('road', 'two-lane'),
        ]);

        expect(buildRoadMarkings(layout).standard).toBe(
            DEFAULT_ROAD_MARKING_STANDARD,
        );
        expect(buildRoadMarkings(layout, { standardId: 'US' }).standard).toBe(
            DEFAULT_ROAD_MARKING_STANDARD,
        );
    });

    it('keeps US markings identical when selected explicitly for junction fixtures', () => {
        const fixtureLayouts: readonly RoadRenderLayout[] = [
            createRoadRenderLayout(PERPENDICULAR_T_JUNCTION_NETWORK),
            createRoadRenderLayout(createXJunctionNetwork()),
            createRoadRenderLayout(SHALLOW_Y_JUNCTION_NETWORK),
            createRoadRenderLayout(ACUTE_T_JUNCTION_NETWORK),
        ];

        fixtureLayouts.forEach((layout: RoadRenderLayout) => {
            const layoutBeforeBuild: RoadRenderLayout = structuredClone(layout);

            expect(buildRoadMarkings(layout, { standardId: 'US' })).toEqual(
                buildRoadMarkings(layout),
            );
            expect(layout).toEqual(layoutBeforeBuild);
        });
    });

    it.each([
        ['two-lane', 2, 1, 0, 0],
        ['four-lane', 2, 2, 1, 0],
        ['one-way-one-lane', 2, 0, 0, 1],
        ['one-way-two-lane', 2, 1, 0, 2],
        ['one-way-four-lane', 2, 3, 0, 4],
    ] as const)(
        'preserves %s rendering semantics',
        (
            profile: RoadProfile,
            expectedSolidLineCount: number,
            expectedDashedLineCount: number,
            expectedDoubleSolidLineCount: number,
            expectedArrowCount: number,
        ) => {
            const markings: RoadMarkingLayout = buildRoadMarkings(
                createLayout([createSection('road', profile)]),
            );

            expect(findMarkings(markings, 'solid-line')).toHaveLength(
                expectedSolidLineCount,
            );
            expect(findMarkings(markings, 'dashed-line')).toHaveLength(
                expectedDashedLineCount,
            );
            expect(findMarkings(markings, 'double-solid-line')).toHaveLength(
                expectedDoubleSolidLineCount,
            );
            expect(findMarkings(markings, 'directional-arrow')).toHaveLength(
                expectedArrowCount,
            );
        },
    );

    it.each([
        ['asymmetric-1-forward-2-backward', [-0.867, 0.867], [-0.3125]],
        ['asymmetric-2-forward-1-backward', [-0.867, 0.867], [0.3125]],
        [
            'asymmetric-2-forward-3-backward',
            [-1.492, 1.492],
            [-0.9375, -0.3125, 0.9375],
        ],
        [
            'asymmetric-3-forward-2-backward',
            [-1.492, 1.492],
            [-0.9375, 0.3125, 0.9375],
        ],
    ] as const)(
        'places all US longitudinal lines on the signed boundaries of %s',
        (profile, expectedEdges, expectedLaneDividers) => {
            const markings: RoadMarkingLayout = buildRoadMarkings(
                createLayout([createSection('road', profile)]),
            );
            const edges: readonly SolidRoadLineMarking[] = findMarkings(
                markings,
                'solid-line',
            ).filter((marking) => marking.role === 'road-edge');
            const laneDividers: readonly DashedRoadLineMarking[] = findMarkings(
                markings,
                'dashed-line',
            ).filter((marking) => marking.role === 'lane-divider');
            const opposingDivider: DoubleSolidRoadLineMarking = findMarkings(
                markings,
                'double-solid-line',
            ).find((marking) => marking.role === 'opposing-direction-divider')!;

            expect(
                edges.map((marking) =>
                    Number(marking.path.points[0].z.toFixed(3)),
                ),
            ).toEqual(expectedEdges);
            expect(
                laneDividers.map((marking) => marking.path.points[0].z),
            ).toEqual(expectedLaneDividers);
            expect(
                opposingDivider.paths.map((path) => path.points[0].z),
            ).toEqual(
                [-1, 1].map(
                    (side) =>
                        getRoadProfileDescriptor(profile).centerOffset +
                        (side *
                            DEFAULT_ROAD_MARKING_STANDARD.doubleSolidLineGap) /
                            2,
                ),
            );
            expect(edges.every((marking) => marking.color === 'white')).toBe(
                true,
            );
            expect(opposingDivider.color).toBe('yellow');
        },
    );

    it('uses yellow opposing-direction markings and white same-direction dividers', () => {
        const markings: RoadMarkingLayout = buildRoadMarkings(
            createLayout([
                createSection('two-way', 'two-lane'),
                createSection('four-way', 'four-lane'),
            ]),
        );
        const twoWayDivider: DashedRoadLineMarking = findDashedMarking(
            markings,
            'section:two-way:lane-divider:0',
        );
        const fourWayDividers: readonly DashedRoadLineMarking[] = findMarkings(
            markings,
            'dashed-line',
        ).filter(
            (marking: DashedRoadLineMarking) =>
                marking.parent.id === 'four-way',
        );
        const fourWayCentre: DoubleSolidRoadLineMarking = findMarkings(
            markings,
            'double-solid-line',
        ).find(
            (marking: DoubleSolidRoadLineMarking) =>
                marking.parent.id === 'four-way',
        )!;

        expect(twoWayDivider.color).toBe('yellow');
        expect(
            fourWayDividers.every((marking) => marking.color === 'white'),
        ).toBe(true);
        expect(fourWayCentre.color).toBe('yellow');
    });

    it.each([
        'one-way-one-lane',
        'one-way-two-lane',
        'one-way-four-lane',
        'highway',
    ] as const)(
        'uses a white right edge and yellow left edge for %s',
        (profile) => {
            const edgeMarkings: readonly SolidRoadLineMarking[] = findMarkings(
                buildRoadMarkings(
                    createLayout([createSection('road', profile)]),
                ),
                'solid-line',
            );

            expect(edgeMarkings.map((marking) => marking.color)).toEqual([
                'yellow',
                'white',
            ]);
            // The road runs along +x, so its left side is at negative z.
            const edgeOffset: number =
                getRoadWidth(profile) / 2 -
                (profile === 'highway'
                    ? HIGHWAY_SHOULDER_WIDTH
                    : DEFAULT_ROAD_MARKING_STANDARD.edgeInset);
            expect(
                edgeMarkings.map((marking) => marking.path.points[0].z),
            ).toEqual([-edgeOffset, edgeOffset]);
        },
    );

    it('keeps the yellow edge on the travel-direction left when a one-way path reverses', () => {
        const edgeMarkings: readonly SolidRoadLineMarking[] = findMarkings(
            buildRoadMarkings(
                createLayout([
                    createSection('reverse', 'one-way-two-lane', [
                        { x: 10, z: 0 },
                        { x: 0, z: 0 },
                    ]),
                ]),
            ),
            'solid-line',
        );
        const yellowEdge: SolidRoadLineMarking | undefined = edgeMarkings.find(
            (marking: SolidRoadLineMarking) => marking.color === 'yellow',
        );
        const whiteEdge: SolidRoadLineMarking | undefined = edgeMarkings.find(
            (marking: SolidRoadLineMarking) => marking.color === 'white',
        );

        expect(yellowEdge?.path.points[0].z).toBeGreaterThan(0);
        expect(whiteEdge?.path.points[0].z).toBeLessThan(0);
    });

    it.each([
        'two-lane',
        'four-lane',
        'one-way-one-lane',
        'one-way-two-lane',
        'one-way-four-lane',
    ] as const)(
        'insets two road edges within the %s asphalt boundary',
        (profile) => {
            const markings: RoadMarkingLayout = buildRoadMarkings(
                createLayout([createSection('road', profile)]),
            );
            const edgeMarkings: readonly SolidRoadLineMarking[] = findMarkings(
                markings,
                'solid-line',
            ).filter(
                (marking: SolidRoadLineMarking) => marking.role === 'road-edge',
            );
            const halfRoadWidth: number = getRoadWidth(profile) / 2;
            const expectedOffset: number =
                halfRoadWidth - DEFAULT_ROAD_MARKING_STANDARD.edgeInset;

            expect(edgeMarkings).toHaveLength(2);
            expect(
                edgeMarkings.map(
                    (marking: SolidRoadLineMarking) => marking.path.points[0].z,
                ),
            ).toEqual([-expectedOffset, expectedOffset]);
            expect(
                edgeMarkings.every(
                    (marking: SolidRoadLineMarking) =>
                        Math.abs(marking.path.points[0].z) + marking.width / 2 <
                        halfRoadWidth,
                ),
            ).toBe(true);
        },
    );

    it('places two-lane and four-lane dividers at their existing offsets', () => {
        const markings: RoadMarkingLayout = buildRoadMarkings(
            createLayout([
                createSection('two', 'two-lane'),
                createSection('four', 'four-lane'),
            ]),
        );
        const twoLaneDivider: DashedRoadLineMarking = findDashedMarking(
            markings,
            'section:two:lane-divider:0',
        );
        const fourLaneDividers: readonly DashedRoadLineMarking[] = findMarkings(
            markings,
            'dashed-line',
        ).filter(
            (marking: RoadMarking): marking is DashedRoadLineMarking =>
                marking.parent.id === 'four',
        );

        expect(twoLaneDivider.role).toBe('opposing-direction-divider');
        expect(twoLaneDivider.path.points[0].z).toBeCloseTo(0);
        expect(
            fourLaneDividers.map((marking) => marking.path.points[0].z),
        ).toEqual([-0.625, 0.625]);
    });

    it('keeps four-lane double-solid divider spacing deterministic', () => {
        const marking: DoubleSolidRoadLineMarking = findDoubleSolidMarking(
            buildRoadMarkings(
                createLayout([createSection('road', 'four-lane')]),
            ),
        );
        const firstPoint: RoadPoint = marking.paths[0].points[0];
        const secondPoint: RoadPoint = marking.paths[1].points[0];

        expect(marking.lineGap).toBe(
            DEFAULT_ROAD_MARKING_STANDARD.doubleSolidLineGap,
        );
        expect(Math.abs(secondPoint.z - firstPoint.z)).toBeCloseTo(
            DEFAULT_ROAD_MARKING_STANDARD.doubleSolidLineGap,
        );
    });

    it('describes distance-based dash lengths and gaps on a short road', () => {
        const marking: DashedRoadLineMarking = findDashedMarking(
            buildRoadMarkings(
                createLayout([
                    createSection('short', 'two-lane', [
                        { x: 0, z: 0 },
                        { x: 0.2, z: 0 },
                    ]),
                ]),
            ),
            'section:short:lane-divider:0',
        );

        expect(marking.dashLength).toBe(
            DEFAULT_ROAD_MARKING_STANDARD.dashLength,
        );
        expect(marking.gapLength).toBe(DEFAULT_ROAD_MARKING_STANDARD.dashGap);
        expect(marking.path.startDistance).toBe(0);
        expect(marking.path.endDistance).toBeCloseTo(0.2);
    });

    it('uses complete, evenly spaced dashes without a terminal fragment', () => {
        const dashRanges: readonly RoadMarkingDashRange[] =
            getRoadMarkingDashRanges(
                {
                    endDistance: 4.2,
                    points: [
                        { x: 0, z: 0 },
                        { x: 4.2, z: 0 },
                    ],
                    startDistance: 0,
                },
                DEFAULT_ROAD_MARKING_STANDARD.dashLength,
                DEFAULT_ROAD_MARKING_STANDARD.dashGap,
            );

        expect(dashRanges).toHaveLength(2);
        expect(dashRanges[0].startDistance).toBe(0);
        expect(dashRanges[0].endDistance).toBeCloseTo(0.5208333333);
        expect(dashRanges[1].startDistance).toBeCloseTo(2.0833333333);
        expect(dashRanges[1].endDistance).toBeCloseTo(2.6041666667);
        expect(
            dashRanges.every(
                (dashRange) =>
                    Math.abs(
                        dashRange.endDistance -
                            dashRange.startDistance -
                            DEFAULT_ROAD_MARKING_STANDARD.dashLength,
                    ) < 0.000001,
            ),
        ).toBe(true);
    });

    it('omits a short dash when a junction-facing interval is too short', () => {
        const dashRanges: readonly RoadMarkingDashRange[] =
            getRoadMarkingDashRanges(
                {
                    endDistance: 0.24,
                    points: [
                        { x: 0, z: 0 },
                        { x: 0.24, z: 0 },
                    ],
                    startDistance: 0,
                },
                DEFAULT_ROAD_MARKING_STANDARD.dashLength,
                DEFAULT_ROAD_MARKING_STANDARD.dashGap,
                DEFAULT_ROAD_MARKING_STANDARD.dashLength,
            );

        expect(dashRanges).toEqual([]);
    });

    it.each([
        [
            createCurvedRoadPath([
                { x: 0, z: 0 },
                { x: 5, z: 0.25 },
                { x: 10, z: 0 },
            ]),
        ],
        [
            createCurvedRoadPath([
                { x: 0, z: 0 },
                { x: 0, z: 8 },
                { x: 7, z: 8 },
            ]),
        ],
    ])(
        'keeps curved divider offsets finite and consistently sampled',
        (path) => {
            const marking: DashedRoadLineMarking = findDashedMarking(
                buildRoadMarkings(
                    createLayout([createSection('curve', 'four-lane', path)]),
                ),
                'section:curve:lane-divider:0',
            );

            for (let index: number = 0; index < path.length; index += 1) {
                const expected: RoadPoint = calculatePathOffsetPoint(
                    path,
                    index,
                    -0.625,
                );
                const actual: RoadPoint = marking.path.points[index];

                expect(actual.x).toBeCloseTo(expected.x);
                expect(actual.z).toBeCloseTo(expected.z);
                expect(
                    Number.isFinite(actual.x) && Number.isFinite(actual.z),
                ).toBe(true);
            }

            expect(hasSelfIntersection(marking.path.points)).toBe(false);
        },
    );

    it('keeps curved edge paths inside the sampled road boundaries', () => {
        const path: readonly RoadPoint[] = createCurvedRoadPath([
            { x: 0, z: 0 },
            { x: 2, z: 5 },
            { x: 8, z: 4 },
        ]);
        const edgeMarkings: readonly SolidRoadLineMarking[] = findMarkings(
            buildRoadMarkings(
                createLayout([
                    createSection('curve', 'one-way-four-lane', path),
                ]),
            ),
            'solid-line',
        );
        const edgeOffset: number =
            getRoadWidth('one-way-four-lane') / 2 -
            DEFAULT_ROAD_MARKING_STANDARD.edgeInset;

        expect(edgeMarkings).toHaveLength(2);

        for (const [index, marking] of edgeMarkings.entries()) {
            const side: -1 | 1 = index === 0 ? -1 : 1;

            marking.path.points.forEach(
                (point: RoadPoint, pointIndex: number) => {
                    expect(point.x).toBeCloseTo(
                        calculatePathOffsetPoint(
                            path,
                            pointIndex,
                            edgeOffset * side,
                        ).x,
                    );
                    expect(point.z).toBeCloseTo(
                        calculatePathOffsetPoint(
                            path,
                            pointIndex,
                            edgeOffset * side,
                        ).z,
                    );
                },
            );
            expect(hasSelfIntersection(marking.path.points)).toBe(false);
        }
    });

    it('follows a curved asymmetric profile with signed divider and edge offsets', () => {
        const path: readonly RoadPoint[] = createCurvedRoadPath([
            { x: 0, z: 0 },
            { x: 2, z: 5 },
            { x: 8, z: 4 },
        ]);
        const markings: RoadMarkingLayout = buildRoadMarkings(
            createLayout([
                createSection('curve', 'asymmetric-2-forward-3-backward', path),
            ]),
        );
        const divider: DashedRoadLineMarking = findMarkings(
            markings,
            'dashed-line',
        ).find((marking) => marking.role === 'lane-divider')!;
        const edges: readonly SolidRoadLineMarking[] = findMarkings(
            markings,
            'solid-line',
        ).filter((marking) => marking.role === 'road-edge');
        const expectedOffsets: readonly number[] = [-1.4925, 1.4925];

        expect(edges).toHaveLength(2);
        for (const [edgeIndex, edge] of edges.entries()) {
            edge.path.points.forEach((point, pointIndex) => {
                const expected: RoadPoint = calculatePathOffsetPoint(
                    path,
                    pointIndex,
                    expectedOffsets[edgeIndex],
                );
                expect(point.x).toBeCloseTo(expected.x);
                expect(point.z).toBeCloseTo(expected.z);
            });
        }
        divider.path.points.forEach((point, pointIndex) => {
            const expected: RoadPoint = calculatePathOffsetPoint(
                path,
                pointIndex,
                -0.9375,
            );
            expect(point.x).toBeCloseTo(expected.x);
            expect(point.z).toBeCloseTo(expected.z);
        });
    });

    it('orients reversed and rotated asymmetric markings with the road path', () => {
        const reversed: RoadMarkingLayout = buildRoadMarkings(
            createLayout([
                createSection('reversed', 'asymmetric-2-forward-1-backward', [
                    { x: 10, z: 0 },
                    { x: 0, z: 0 },
                ]),
            ]),
        );
        const reversedEdges: readonly SolidRoadLineMarking[] = findMarkings(
            reversed,
            'solid-line',
        ).filter((marking) => marking.role === 'road-edge');
        const reversedLaneDivider: DashedRoadLineMarking = findMarkings(
            reversed,
            'dashed-line',
        ).find((marking) => marking.role === 'lane-divider')!;
        const rotated: RoadMarkingLayout = buildRoadMarkings(
            createLayout([
                createSection('rotated', 'asymmetric-2-forward-3-backward', [
                    { x: 0, z: 0 },
                    { x: 0, z: 10 },
                ]),
            ]),
        );
        const rotatedEdges: readonly SolidRoadLineMarking[] = findMarkings(
            rotated,
            'solid-line',
        ).filter((marking) => marking.role === 'road-edge');
        const rotatedLaneDivider: DashedRoadLineMarking = findMarkings(
            rotated,
            'dashed-line',
        ).find((marking) => marking.role === 'lane-divider')!;

        expect(
            reversedEdges.map((marking) =>
                Number(marking.path.points[0].z.toFixed(3)),
            ),
        ).toEqual([0.867, -0.867]);
        expect(reversedLaneDivider.path.points[0].z).toBeCloseTo(-0.3125);
        expect(
            rotatedEdges.map((marking) =>
                Number(marking.path.points[0].x.toFixed(3)),
            ),
        ).toEqual([1.492, -1.492]);
        expect(rotatedLaneDivider.path.points[0].x).toBeCloseTo(0.9375);
    });

    it('reverses directional arrow orientation with its road path', () => {
        const markings: RoadMarkingLayout = buildRoadMarkings(
            createLayout([
                createSection('forward', 'one-way-one-lane'),
                createSection('backward', 'one-way-one-lane', [
                    { x: 10, z: 0 },
                    { x: 0, z: 0 },
                ]),
            ]),
        );
        const arrows: readonly DirectionalArrowRoadMarking[] = findMarkings(
            markings,
            'directional-arrow',
        );

        expect(
            arrows.find((arrow) => arrow.parent.id === 'forward')?.direction,
        ).toEqual({ x: 1, z: 0 });
        expect(
            arrows.find((arrow) => arrow.parent.id === 'backward')?.direction,
        ).toEqual({ x: -1, z: 0 });
    });

    it('insets ordinary intersection-facing section markings', () => {
        const section: RoadRenderSection = createSection(
            'trimmed',
            'two-lane',
            undefined,
            {
                hasEndJunction: true,
                hasStartJunction: true,
            },
        );
        const layout = buildRoadMarkings(createLayout([section]));
        const marking: DashedRoadLineMarking = findDashedMarking(
            layout,
            'section:trimmed:lane-divider:0',
        );
        const approaches = findMarkings(layout, 'solid-line').filter(({ id }) =>
            id.startsWith('section:trimmed:lane-divider:0:approach:'),
        );
        const solidLength: number =
            DEFAULT_ROAD_MARKING_STANDARD.approachSolidLength;

        // The lane line is solid on both approaches and dashed in between.
        expect(approaches).toHaveLength(2);
        expect(approaches[0].path.startDistance).toBe(
            ROAD_MARKING_JUNCTION_INSET,
        );
        expect(approaches[1].path.endDistance).toBeCloseTo(
            10 - ROAD_MARKING_JUNCTION_INSET,
        );
        expect(marking.path.startDistance).toBeCloseTo(
            ROAD_MARKING_JUNCTION_INSET + solidLength,
        );
        expect(marking.path.endDistance).toBeCloseTo(
            10 - ROAD_MARKING_JUNCTION_INSET - solidLength,
        );
    });

    it('does not place markings on T and X intersection surfaces', () => {
        const tLayout: RoadRenderLayout = createRoadRenderLayout(
            createTJunctionNetwork(),
        );
        const xLayout: RoadRenderLayout = createRoadRenderLayout(
            createXJunctionNetwork(),
        );

        expect(
            findMarkings(buildRoadMarkings(tLayout), 'solid-line').filter(
                (marking: RoadMarking) => marking.parent.type === 'junction',
            ),
        ).toHaveLength(0);
        expect(
            buildRoadMarkings(xLayout).markings.every(
                (marking: RoadMarking) => marking.parent.type === 'section',
            ),
        ).toBe(true);
        expect(
            xLayout.sections.every((section: RoadRenderSection) =>
                buildRoadMarkings(xLayout).markings.some(
                    (marking: RoadMarking) =>
                        marking.parent.type === 'section' &&
                        marking.parent.id === section.id,
                ),
            ),
        ).toBe(true);
    });

    it('clips close-angle section markings to the shared junction boundary', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            CLOSE_ANGLE_DOUBLE_SIDE_JUNCTION_NETWORK,
        );
        const markings: RoadMarkingLayout = buildRoadMarkings(layout);
        const clippedSection: RoadRenderSection = layout.sections.find(
            (section: RoadRenderSection) => section.id === 'north-east-arm',
        )!;
        const clippedDivider: DashedRoadLineMarking = findDashedMarking(
            markings,
            'section:north-east-arm:lane-divider:0',
        );
        const sectionPaths: readonly RoadMarkingPath[] = [clippedDivider.path];

        expect(clippedSection.endJunctionId).toBeNull();
        expect(clippedSection.startJunctionId).toBe('junction');
        expect(
            sectionPaths.every(
                (path: RoadMarkingPath) =>
                    path.startDistance < path.endDistance,
            ),
        ).toBe(true);
        expect(clippedDivider.path.startDistance).toBeGreaterThan(
            ROAD_MARKING_JUNCTION_INSET,
        );
    });

    it('clips markings on a curved close-angle approach', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            CLOSE_ANGLE_CURVED_SIDE_JUNCTION_NETWORK,
        );
        const marking: DashedRoadLineMarking = findDashedMarking(
            buildRoadMarkings(layout),
            'section:north-east-arm:lane-divider:0',
        );

        expect(marking.path.startDistance).toBeGreaterThan(
            ROAD_MARKING_JUNCTION_INSET,
        );
    });

    it('clips angled edge markings that remain inside a concave junction boundary', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            ANGLED_CONCAVE_JUNCTION_NETWORK,
        );
        const junction: RoadJunctionPolygon = layout.junctions[0];
        const edgeMarkings: readonly SolidRoadLineMarking[] = findMarkings(
            buildRoadMarkings(layout),
            'solid-line',
        ).filter(
            (marking: SolidRoadLineMarking) =>
                marking.parent.id === 'arm-2' && marking.role === 'road-edge',
        );

        expect(edgeMarkings).toHaveLength(2);
        edgeMarkings.forEach((marking: SolidRoadLineMarking) => {
            expect(
                isPointInsidePolygon(
                    getRoadPathPointAtDistance(
                        marking.path.points,
                        marking.path.startDistance + 0.01,
                    ),
                    junction.points,
                ),
            ).toBe(false);
        });
    });

    it('clips an edge marking that starts inside a nearby junction boundary', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            NEARBY_JUNCTION_EDGE_CLIPPING_NETWORK,
        );
        const edgeMarkings: readonly SolidRoadLineMarking[] = findMarkings(
            buildRoadMarkings(layout),
            'solid-line',
        ).filter(
            (candidate: SolidRoadLineMarking) =>
                candidate.parent.id === 'nearby-branch' &&
                candidate.role === 'road-edge',
        );
        const nearbyJunction: RoadJunctionPolygon = layout.junctions.find(
            (junction: RoadJunctionPolygon) => junction.nodeId === 'junction-b',
        )!;

        expect(edgeMarkings.map((marking) => marking.id)).toEqual([
            'section:nearby-branch:road-edge:0',
            'section:nearby-branch:road-edge:1',
        ]);
        edgeMarkings.forEach((marking: SolidRoadLineMarking) => {
            expect(
                isPointInsidePolygon(
                    getRoadPathPointAtDistance(
                        marking.path.points,
                        marking.path.startDistance + 0.01,
                    ),
                    nearbyJunction.points,
                ),
            ).toBe(false);
        });
    });

    it('clips degree-two junction markings at a nearby multi-road boundary', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            CURVED_JOIN_NEARBY_JUNCTION_NETWORK,
        );
        const marking: SolidRoadLineMarking = findMarkings(
            buildRoadMarkings(layout),
            'solid-line',
        ).find(
            (candidate: SolidRoadLineMarking) =>
                candidate.id === 'junction:curve:road-edge:1',
        )!;
        const nearbyJunction: RoadJunctionPolygon = layout.junctions.find(
            (junction: RoadJunctionPolygon) => junction.nodeId === 'junction',
        )!;

        expect(
            isPointInsidePolygon(
                getRoadPathPointAtDistance(
                    marking.path.points,
                    marking.path.endDistance - 0.01,
                ),
                nearbyJunction.points,
            ),
        ).toBe(false);
    });

    it('keeps curved double-yellow strokes on one shared interval', () => {
        const marking: DoubleSolidRoadLineMarking = findDoubleSolidMarking(
            buildRoadMarkings(
                createRoadRenderLayout(
                    CURVED_MAIN_DOUBLE_YELLOW_JUNCTION_NETWORK,
                ),
            ),
        );

        expect(marking.paths[0].startDistance).toBe(
            marking.paths[1].startDistance,
        );
        expect(marking.paths[0].endDistance).toBe(marking.paths[1].endDistance);
    });

    it('does not create an isolated dash on a short section between junctions', () => {
        const markings: readonly RoadMarking[] = buildRoadMarkings(
            createRoadRenderLayout(SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK),
        ).markings;
        const shortDivider: DashedRoadLineMarking | undefined = markings.find(
            (marking): marking is DashedRoadLineMarking =>
                marking.kind === 'dashed-line' &&
                marking.id === 'section:short-main:lane-divider:0',
        );

        // The short section is covered by the solid approach lines.
        expect(
            shortDivider === undefined ||
                getRoadMarkingDashRanges(
                    shortDivider.path,
                    shortDivider.dashLength,
                    shortDivider.gapLength,
                    shortDivider.shouldSuppressShortDash
                        ? shortDivider.dashLength
                        : 0,
                ).length === 0,
        ).toBe(true);
        expect(
            markings.some(({ id }) =>
                id.startsWith('section:short-main:lane-divider:0:approach:'),
            ),
        ).toBe(true);
    });

    it('derives curved two-road and profile-transition markings from junction paths', () => {
        const curvedLayout: RoadRenderLayout = createRoadRenderLayout(
            createCurvedTwoRoadNetwork(),
        );
        const transitionLayout: RoadRenderLayout = createRoadRenderLayout(
            createProfileTransitionNetwork(),
        );

        expect(
            curvedLayout.junctions.some(
                (junction: RoadJunctionPolygon) =>
                    junction.pathPoints !== null &&
                    buildRoadMarkings(curvedLayout).markings.some(
                        (marking: RoadMarking) =>
                            marking.parent.type === 'junction' &&
                            marking.parent.id === junction.nodeId,
                    ),
            ),
        ).toBe(true);
        expect(
            findMarkings(
                buildRoadMarkings(transitionLayout),
                'double-solid-line',
            ).some(
                (marking: DoubleSolidRoadLineMarking) =>
                    marking.parent.type === 'junction' &&
                    marking.role === 'profile-transition',
            ),
        ).toBe(true);
    });

    it.each([
        ['one-way-one-lane', 'one-way-four-lane'],
        ['one-way-four-lane', 'one-way-two-lane'],
    ] as const)(
        'does not add an opposing-direction divider to %s and %s',
        (startProfile: RoadProfile, endProfile: RoadProfile) => {
            const layout: RoadMarkingLayout = buildRoadMarkings(
                createRoadRenderLayout(
                    createProfileTransitionNetwork(startProfile, endProfile),
                ),
            );

            expect(
                findMarkings(layout, 'double-solid-line').filter(
                    (marking: DoubleSolidRoadLineMarking) =>
                        marking.parent.type === 'junction' &&
                        marking.role === 'profile-transition',
                ),
            ).toEqual([]);
        },
    );

    it('tapers two road-edge markings through a profile transition', () => {
        const markings: RoadMarkingLayout = buildRoadMarkings(
            createRoadRenderLayout(createProfileTransitionNetwork()),
        );
        const edgeMarkings: readonly SolidRoadLineMarking[] = findMarkings(
            markings,
            'solid-line',
        ).filter(
            (marking: SolidRoadLineMarking) =>
                marking.parent.type === 'junction' &&
                marking.role === 'road-edge',
        );

        expect(edgeMarkings).toHaveLength(2);
        expect(
            edgeMarkings.map((marking: SolidRoadLineMarking) =>
                Math.abs(marking.path.points[0].z),
            ),
        ).toEqual([
            getRoadWidth('two-lane') / 2 -
                DEFAULT_ROAD_MARKING_STANDARD.edgeInset,
            getRoadWidth('two-lane') / 2 -
                DEFAULT_ROAD_MARKING_STANDARD.edgeInset,
        ]);
        expect(
            edgeMarkings.map((marking: SolidRoadLineMarking) =>
                Math.abs(marking.path.points.at(-1)!.z),
            ),
        ).toEqual([
            getRoadWidth('four-lane') / 2 -
                DEFAULT_ROAD_MARKING_STANDARD.edgeInset,
            getRoadWidth('four-lane') / 2 -
                DEFAULT_ROAD_MARKING_STANDARD.edgeInset,
        ]);
    });

    it('keeps one-way transition edges yellow on the left and white on the right', () => {
        const markings: RoadMarkingLayout = buildRoadMarkings(
            createRoadRenderLayout(
                createProfileTransitionNetwork(
                    'one-way-one-lane',
                    'one-way-four-lane',
                ),
            ),
        );
        const edgeMarkings: readonly SolidRoadLineMarking[] = findMarkings(
            markings,
            'solid-line',
        ).filter(
            (marking: SolidRoadLineMarking) =>
                marking.parent.type === 'junction' &&
                marking.role === 'road-edge',
        );

        expect(edgeMarkings.map((marking) => marking.color)).toEqual([
            'yellow',
            'white',
        ]);
    });

    it.each([false, true])(
        'keeps the edge colours in a bend of a highway (stored in reverse: %s)',
        (isReversed) => {
            const segments: RoadNetwork['segments'] = [
                {
                    endNodeId: 'bend',
                    id: 'first',
                    profile: 'highway',
                    startNodeId: 'start',
                },
                {
                    endNodeId: 'end',
                    id: 'second',
                    profile: 'highway',
                    startNodeId: 'bend',
                },
            ];
            const edges: readonly SolidRoadLineMarking[] = findMarkings(
                buildRoadMarkings(
                    createRoadRenderLayout({
                        nodes: [
                            { id: 'start', point: { x: -10, z: 0 } },
                            { id: 'bend', point: { x: 0, z: 0 } },
                            { id: 'end', point: { x: 0, z: 10 } },
                        ],
                        segments: isReversed
                            ? [...segments].reverse()
                            : segments,
                    }),
                ),
                'solid-line',
            ).filter(({ parent }) => parent.type === 'junction');

            // The road turns right, so the left line is the longer one.
            expect(edges).toHaveLength(2);
            const [yellow, white] = ['yellow', 'white'].map(
                (color) => edges.find((edge) => edge.color === color)!.path,
            );
            expect(yellow.endDistance).toBeGreaterThan(white.endDistance);
        },
    );

    it('continues the lane line between a highway and a two-lane one-way road', () => {
        const lines = findMarkings(
            buildRoadMarkings(
                createRoadRenderLayout(
                    createProfileTransitionNetwork(
                        'highway',
                        'one-way-two-lane',
                    ),
                ),
            ),
            'dashed-line',
        ).filter(({ parent }) => parent.type === 'junction');

        expect(lines).toHaveLength(1);
        expect(lines[0].color).toBe('white');
        expect(lines[0].path.points.every(({ z }) => z === 0)).toBe(true);
    });

    it('uses white edges and yellow centre markings through a two-way transition', () => {
        const markings: RoadMarkingLayout = buildRoadMarkings(
            createRoadRenderLayout(createProfileTransitionNetwork()),
        );
        const transitionMarkings: readonly RoadMarking[] =
            markings.markings.filter(
                (marking: RoadMarking) => marking.parent.type === 'junction',
            );

        expect(
            transitionMarkings
                .filter((marking: RoadMarking) => marking.role === 'road-edge')
                .map((marking: RoadMarking) => marking.color),
        ).toEqual(['white', 'white']);
        expect(
            transitionMarkings.find(
                (marking: RoadMarking) =>
                    marking.kind === 'double-solid-line' &&
                    marking.role === 'profile-transition',
            )?.color,
        ).toBe('yellow');
        expect(
            transitionMarkings
                .filter(
                    (marking: RoadMarking) => marking.kind === 'dashed-line',
                )
                .every((marking: RoadMarking) => marking.color === 'white'),
        ).toBe(true);
    });

    it('dots the line of an opening lane and stops the line of an ending lane', () => {
        const layout = createRoadRenderLayout(createProfileTransitionNetwork());
        const { nodeId, pathPoints, transition } = layout.junctions.find(
            (junction) => junction.transition !== null,
        )!;
        const laneLines = findMarkings(
            buildRoadMarkings(layout),
            'dashed-line',
        ).filter(
            ({ parent, role }) =>
                parent.type === 'junction' &&
                parent.id === nodeId &&
                role === 'profile-transition',
        );
        const dotted = laneLines.filter(({ id }) => id.endsWith(':dotted'));

        // Only the lanes in the direction of the wide road open here.
        expect(dotted).toHaveLength(1);
        expect(dotted[0].dashLength).toBe(
            DEFAULT_ROAD_MARKING_STANDARD.dotLength,
        );
        const start: number = pathPoints![0].x;
        const { left, right } = transition!;
        expect(dotted[0].path.points.every(({ z }) => z > 0)).toBe(true);
        expect(dotted[0].path.points[0].x - start).toBeCloseTo(
            right.startDistance + (right.endDistance - right.startDistance) / 3,
            0,
        );
        // No line leads into the lane that ends on the other side.
        for (const { path } of laneLines) {
            for (const { x, z } of path.points) {
                if (z < 0) {
                    expect(x - start).toBeGreaterThan(left.endDistance - 0.01);
                }
            }
        }
    });

    it('rebuilds markings after road splitting, removal, and snapshot reconstruction', () => {
        const initialNetwork: RoadNetwork = createLinearRoadNetwork();
        const initialLayout: RoadMarkingLayout = buildRoadMarkings(
            createRoadRenderLayout(initialNetwork),
        );
        const splitNetwork: RoadNetwork = expectInsertionSuccess(
            insertRoadSegment(initialNetwork, null, { x: 5, z: -5 }, null, {
                x: 5,
                z: 5,
            }),
        ).network;
        const splitLayout: RoadMarkingLayout = buildRoadMarkings(
            createRoadRenderLayout(splitNetwork),
        );
        const removedNetwork: RoadNetwork = expectRemovalSuccess(
            removeRoadSection(splitNetwork, 'segment-1', { x: 0, z: 0 }, 6),
        ).network;

        expect(splitLayout.markings.map((marking) => marking.id)).not.toEqual(
            initialLayout.markings.map((marking) => marking.id),
        );
        expect(
            buildRoadMarkings(
                createRoadRenderLayout(removedNetwork),
            ).markings.every(
                (marking: RoadMarking) => marking.parent.id !== 'segment-1',
            ),
        ).toBe(true);
        expect(
            buildRoadMarkings(createRoadRenderLayout(initialNetwork)),
        ).toEqual(initialLayout);
    });

    it('orders IDs deterministically and does not mutate or expose mutable input data', () => {
        const layout: RoadRenderLayout = createLayout([
            createSection('b', 'four-lane'),
            createSection('a', 'one-way-two-lane'),
        ]);
        const before: string = JSON.stringify(layout);
        const first: RoadMarkingLayout = buildRoadMarkings(layout);
        const second: RoadMarkingLayout = buildRoadMarkings({
            ...layout,
            sections: [...layout.sections].reverse(),
        });

        expect(first.markings.map((marking) => marking.id)).toEqual(
            second.markings.map((marking) => marking.id),
        );
        expect(JSON.stringify(layout)).toBe(before);
        expect(Object.isFrozen(first)).toBe(true);
        expect(Object.isFrozen(first.markings)).toBe(true);
        expect(Object.isFrozen(first.markings[0])).toBe(true);
    });

    it('ignores degenerate and non-finite geometry without creating invalid data', () => {
        const markings: RoadMarkingLayout = buildRoadMarkings(
            createLayout([
                createSection('repeated', 'two-lane', [
                    { x: 0, z: 0 },
                    { x: 0, z: 0 },
                ]),
                createSection('invalid', 'four-lane', [
                    { x: 0, z: 0 },
                    { x: Number.NaN, z: 1 },
                ]),
            ]),
        );

        expect(markings.markings).toEqual([]);
    });
});

function createLayout(
    sections: readonly RoadRenderSection[],
    junctions: readonly RoadJunctionPolygon[] = [],
): RoadRenderLayout {
    return { junctions, sections };
}

function createSection(
    id: string,
    profile: RoadProfile,
    pathPoints: readonly RoadPoint[] = [
        { x: 0, z: 0 },
        { x: 10, z: 0 },
    ],
    overrides: Partial<RoadRenderSection> = {},
): RoadRenderSection {
    return {
        endPoint: pathPoints.at(-1)!,
        endJunctionId: null,
        hasEndCap: true,
        hasEndCurvedJunction: false,
        hasEndJunction: false,
        hasStartCap: true,
        hasStartCurvedJunction: false,
        hasStartJunction: false,
        id,
        lanePathPoints: pathPoints,
        pathPoints,
        profile,
        startJunctionId: null,
        startPoint: pathPoints[0],
        ...overrides,
    };
}

function findMarkings<TKind extends RoadMarking['kind']>(
    layout: RoadMarkingLayout,
    kind: TKind,
): readonly Extract<RoadMarking, { readonly kind: TKind }>[] {
    return layout.markings.filter(
        (
            marking: RoadMarking,
        ): marking is Extract<RoadMarking, { readonly kind: TKind }> =>
            marking.kind === kind,
    );
}

function findDashedMarking(
    layout: RoadMarkingLayout,
    id: string,
): DashedRoadLineMarking {
    const marking: DashedRoadLineMarking | undefined = findMarkings(
        layout,
        'dashed-line',
    ).find((item: DashedRoadLineMarking) => item.id === id);

    expect(marking).toBeDefined();

    return marking!;
}

function findDoubleSolidMarking(
    layout: RoadMarkingLayout,
): DoubleSolidRoadLineMarking {
    const marking: DoubleSolidRoadLineMarking | undefined = findMarkings(
        layout,
        'double-solid-line',
    )[0];

    expect(marking).toBeDefined();

    return marking!;
}

function getRoadPathPointAtDistance(
    points: readonly RoadPoint[],
    targetDistance: number,
): RoadPoint {
    let travelledDistance: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        const startPoint: RoadPoint = points[index];
        const endPoint: RoadPoint = points[index + 1];
        const segmentLength: number = Math.hypot(
            endPoint.x - startPoint.x,
            endPoint.z - startPoint.z,
        );

        if (travelledDistance + segmentLength >= targetDistance) {
            const progress: number =
                segmentLength === 0
                    ? 0
                    : (targetDistance - travelledDistance) / segmentLength;

            return {
                x: startPoint.x + (endPoint.x - startPoint.x) * progress,
                z: startPoint.z + (endPoint.z - startPoint.z) * progress,
            };
        }

        travelledDistance += segmentLength;
    }

    return points.at(-1)!;
}

function isPointInsidePolygon(
    point: RoadPoint,
    polygon: readonly RoadPoint[],
): boolean {
    let isInside: boolean = false;

    for (
        let index = 0, previousIndex = polygon.length - 1;
        index < polygon.length;
        previousIndex = index++
    ) {
        const currentPoint: RoadPoint = polygon[index];
        const previousPoint: RoadPoint = polygon[previousIndex];
        const crossesPointHeight: boolean =
            currentPoint.z > point.z !== previousPoint.z > point.z;

        if (
            crossesPointHeight &&
            point.x <
                ((previousPoint.x - currentPoint.x) *
                    (point.z - currentPoint.z)) /
                    (previousPoint.z - currentPoint.z) +
                    currentPoint.x
        ) {
            isInside = !isInside;
        }
    }

    return isInside;
}

function createLinearRoadNetwork(): RoadNetwork {
    return expectAddSuccess(
        addRoadSegment(createRoadNetwork(), null, { x: 0, z: 0 }, null, {
            x: 10,
            z: 0,
        }),
    ).network;
}

function createTJunctionNetwork(): RoadNetwork {
    const horizontal: RoadNetwork = createLinearRoadNetwork();

    return expectInsertionSuccess(
        insertRoadSegment(horizontal, null, { x: 5, z: 0 }, null, {
            x: 5,
            z: 5,
        }),
    ).network;
}

function createXJunctionNetwork(): RoadNetwork {
    const horizontal: RoadNetwork = createLinearRoadNetwork();

    return expectInsertionSuccess(
        insertRoadSegment(horizontal, null, { x: 5, z: -5 }, null, {
            x: 5,
            z: 5,
        }),
    ).network;
}

function createCurvedTwoRoadNetwork(): RoadNetwork {
    const firstRoad: AddedRoadSegment = expectAddSuccess(
        addRoadSegment(createRoadNetwork(), null, { x: -8, z: 0 }, null, {
            x: 0,
            z: 0,
        }),
    );

    return expectAddSuccess(
        addRoadSegment(
            firstRoad.network,
            firstRoad.segment.endNodeId,
            { x: 0, z: 0 },
            null,
            { x: 6, z: 6 },
        ),
    ).network;
}

function createProfileTransitionNetwork(
    startProfile: RoadProfile = 'two-lane',
    endProfile: RoadProfile = 'four-lane',
): RoadNetwork {
    const narrowRoad: AddedRoadSegment = expectAddSuccess(
        addRoadSegment(
            createRoadNetwork(),
            null,
            { x: -8, z: 0 },
            null,
            { x: 0, z: 0 },
            startProfile,
        ),
    );

    return expectAddSuccess(
        addRoadSegment(
            narrowRoad.network,
            narrowRoad.segment.endNodeId,
            { x: 0, z: 0 },
            null,
            { x: 8, z: 0 },
            endProfile,
        ),
    ).network;
}

function expectAddSuccess(result: AddRoadSegmentResult): AddedRoadSegment {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(`Expected road insertion to succeed: ${result.error}`);
    }

    return result;
}

function expectInsertionSuccess(
    result: InsertRoadSegmentResult,
): InsertedRoadSegment {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(`Expected road insertion to succeed: ${result.error}`);
    }

    return result;
}

function expectRemovalSuccess(
    result: RemoveRoadSectionResult,
): RemovedRoadSection {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(`Expected road removal to succeed: ${result.error}`);
    }

    return result;
}

function hasSelfIntersection(points: readonly RoadPoint[]): boolean {
    for (let first: number = 0; first < points.length - 3; first += 1) {
        for (
            let second: number = first + 2;
            second < points.length - 1;
            second += 1
        ) {
            if (
                isSegmentIntersecting(
                    points[first],
                    points[first + 1],
                    points[second],
                    points[second + 1],
                )
            ) {
                return true;
            }
        }
    }

    return false;
}

function isSegmentIntersecting(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): boolean {
    const firstStartSide: number = crossProduct(
        firstStart,
        firstEnd,
        secondStart,
    );
    const firstEndSide: number = crossProduct(firstStart, firstEnd, secondEnd);
    const secondStartSide: number = crossProduct(
        secondStart,
        secondEnd,
        firstStart,
    );
    const secondEndSide: number = crossProduct(
        secondStart,
        secondEnd,
        firstEnd,
    );

    return (
        firstStartSide * firstEndSide < 0 && secondStartSide * secondEndSide < 0
    );
}

function crossProduct(
    lineStart: RoadPoint,
    lineEnd: RoadPoint,
    point: RoadPoint,
): number {
    return (
        (lineEnd.x - lineStart.x) * (point.z - lineStart.z) -
        (lineEnd.z - lineStart.z) * (point.x - lineStart.x)
    );
}
