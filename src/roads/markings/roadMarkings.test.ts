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
} from '../network';
import {
    calculatePathOffsetPoint,
    createCurvedRoadPath,
    createRoadRenderLayout,
    type RoadJunctionPolygon,
    type RoadRenderLayout,
    type RoadRenderSection,
} from '../roadGeometry';
import type { RoadPoint, RoadProfile } from '../model';
import {
    buildRoadMarkings,
    ROAD_MARKING_DASH_LENGTH,
    ROAD_MARKING_DOUBLE_LINE_GAP,
    ROAD_MARKING_GAP_LENGTH,
    ROAD_MARKING_JUNCTION_INSET,
    type DashedRoadLineMarking,
    type DoubleSolidRoadLineMarking,
    type RoadMarking,
    type RoadMarkingLayout,
} from './roadMarkings';

describe('buildRoadMarkings', () => {
    it.each([
        ['two-lane', 1, 0, 0],
        ['four-lane', 2, 1, 0],
        ['one-way-one-lane', 0, 0, 1],
        ['one-way-two-lane', 1, 0, 2],
        ['one-way-four-lane', 3, 0, 4],
    ] as const)(
        'preserves %s rendering semantics',
        (
            profile: RoadProfile,
            expectedDashedLineCount: number,
            expectedDoubleSolidLineCount: number,
            expectedArrowCount: number,
        ) => {
            const markings: RoadMarkingLayout = buildRoadMarkings(
                createLayout([createSection('road', profile)]),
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

        expect(marking.lineGap).toBe(ROAD_MARKING_DOUBLE_LINE_GAP);
        expect(Math.abs(secondPoint.z - firstPoint.z)).toBeCloseTo(
            ROAD_MARKING_DOUBLE_LINE_GAP,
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

        expect(marking.dashLength).toBe(ROAD_MARKING_DASH_LENGTH);
        expect(marking.gapLength).toBe(ROAD_MARKING_GAP_LENGTH);
        expect(marking.path.startDistance).toBe(0);
        expect(marking.path.endDistance).toBeCloseTo(0.2);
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
        const arrows = findMarkings(markings, 'directional-arrow');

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
        const marking: DashedRoadLineMarking = findDashedMarking(
            buildRoadMarkings(createLayout([section])),
            'section:trimmed:lane-divider:0',
        );

        expect(marking.path.startDistance).toBe(ROAD_MARKING_JUNCTION_INSET);
        expect(marking.path.endDistance).toBeCloseTo(
            10 - ROAD_MARKING_JUNCTION_INSET,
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
        hasEndCap: true,
        hasEndCurvedJunction: false,
        hasEndJunction: false,
        hasStartCap: true,
        hasStartCurvedJunction: false,
        hasStartJunction: false,
        id,
        pathPoints,
        profile,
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
    const firstRoad = expectAddSuccess(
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

function createProfileTransitionNetwork(): RoadNetwork {
    const narrowRoad = expectAddSuccess(
        addRoadSegment(
            createRoadNetwork(),
            null,
            { x: -8, z: 0 },
            null,
            { x: 0, z: 0 },
            'two-lane',
        ),
    );

    return expectAddSuccess(
        addRoadSegment(
            narrowRoad.network,
            narrowRoad.segment.endNodeId,
            { x: 0, z: 0 },
            null,
            { x: 8, z: 0 },
            'four-lane',
        ),
    ).network;
}

function expectAddSuccess(
    result: AddRoadSegmentResult,
): Extract<AddRoadSegmentResult, { readonly success: true }> {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(`Expected road insertion to succeed: ${result.error}`);
    }

    return result;
}

function expectInsertionSuccess(
    result: InsertRoadSegmentResult,
): Extract<InsertRoadSegmentResult, { readonly success: true }> {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(`Expected road insertion to succeed: ${result.error}`);
    }

    return result;
}

function expectRemovalSuccess(
    result: RemoveRoadSectionResult,
): Extract<RemoveRoadSectionResult, { readonly success: true }> {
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
                segmentsIntersect(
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

function segmentsIntersect(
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
