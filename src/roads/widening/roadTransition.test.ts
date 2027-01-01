import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import {
    calculatePathOffsetPoint,
    createRoadRenderLayout,
    type RoadJunctionPolygon,
} from '#/roads/roadGeometry';
import {
    getJoinCenterOffsets,
    getJoinEdgeOffsets,
    isTransitionTooShort,
} from '#/roads/widening/roadTransition';

const LANE: number = 0.625;

interface RoadOptions {
    readonly controlPoint?: RoadPoint;
    readonly speedLimit?: number;
}

/** Joins a road from (-40, 0) to (0, 0) with a road from (0, 0). */
function createNetwork(
    first: RoadProfile,
    second: RoadProfile,
    end: RoadPoint = { x: 40, z: 0 },
    options: RoadOptions = {},
): RoadNetwork {
    const { controlPoint, speedLimit } = options;
    const createSegment = (
        id: string,
        profile: RoadProfile,
        nodes: readonly [string, string],
    ): RoadSegment => ({
        endNodeId: nodes[1],
        id,
        profile,
        startNodeId: nodes[0],
        ...(speedLimit === undefined ? {} : { speedLimit }),
    });

    return {
        nodes: [
            { id: 'start', point: { x: -40, z: 0 } },
            { id: 'middle', point: { x: 0, z: 0 } },
            { id: 'end', point: end },
        ],
        segments: [
            createSegment('first', first, ['start', 'middle']),
            {
                ...createSegment('second', second, ['middle', 'end']),
                ...(controlPoint === undefined ? {} : { controlPoint }),
            },
        ],
    };
}

function getJoin(network: RoadNetwork): {
    readonly edges: ReturnType<typeof getJoinEdgeOffsets>;
    readonly junction: RoadJunctionPolygon;
    readonly points: readonly RoadPoint[];
} {
    const [junction] = createRoadRenderLayout(network).junctions;
    if (junction.pathPoints === null || junction.pathProfiles === null) {
        throw new Error('Expected a join.');
    }

    return {
        edges: getJoinEdgeOffsets(
            junction.pathPoints,
            junction.pathProfiles,
            junction.transition,
        ),
        junction,
        points: junction.pathPoints,
    };
}

function getLength(junction: RoadJunctionPolygon, side: 'left' | 'right') {
    const { endDistance, startDistance } = junction.transition![side];

    return endDistance - startDistance;
}

describe('road transitions', () => {
    it.each<[RoadProfile, RoadProfile, number, number]>([
        ['two-lane', 'four-lane', 1, 1],
        ['four-lane', 'two-lane', -1, -1],
        ['two-lane', 'asymmetric-2-forward-1-backward', 0.5, 0.5],
        ['two-lane', 'asymmetric-1-forward-2-backward', 0.5, 0.5],
    ])('changes a %s road to %s smoothly', (first, second, left, right) => {
        const { edges } = getJoin(createNetwork(first, second));
        for (const [offsets, lanes] of [
            [edges.left.map((offset) => -offset), left],
            [edges.right, right],
        ] as const) {
            expect(offsets.at(-1)! - offsets[0]).toBeCloseTo(lanes * LANE);
            const steps = offsets
                .slice(1)
                .map((offset, index) => offset - offsets[index]);
            // The edge never turns back, and its direction changes in small
            // steps.
            expect(
                steps.every((step) => step * lanes >= -1e-9 || lanes === 0),
            ).toBe(true);
            expect(
                Math.max(
                    ...steps
                        .slice(1)
                        .map((step, index) => Math.abs(step - steps[index])),
                ),
            ).toBeLessThan(0.012);
        }
    });

    it.each<[RoadProfile, RoadProfile, number]>([
        [
            'asymmetric-2-forward-3-backward',
            'asymmetric-3-forward-2-backward',
            -LANE,
        ],
        [
            'asymmetric-3-forward-2-backward',
            'asymmetric-2-forward-3-backward',
            LANE,
        ],
        [
            'asymmetric-1-forward-2-backward',
            'asymmetric-2-forward-1-backward',
            -LANE,
        ],
    ])(
        'moves only the centre line between %s and %s',
        (first, second, shift) => {
            for (const network of [
                createNetwork(first, second),
                createNetwork(
                    first,
                    second,
                    { x: 20, z: 20 },
                    { controlPoint: { x: 20, z: 0 } },
                ),
            ]) {
                const { edges, junction, points } = getJoin(network);
                const centers = getJoinCenterOffsets(
                    points,
                    junction.pathProfiles!,
                    junction.transition,
                );

                expect(new Set(edges.left).size).toBe(1);
                expect(new Set(edges.right).size).toBe(1);
                expect(centers.at(-1)! - centers[0]).toBeCloseTo(shift);
                expect(
                    centers
                        .slice(1)
                        .every(
                            (center, index) =>
                                (center - centers[index]) * shift >= -1e-9,
                        ),
                ).toBe(true);
                expect(isTransitionTooShort(junction)).toBe(false);
            }
        },
    );

    it('uses both roads for a centre line that moves', () => {
        const { junction } = getJoin(
            createNetwork(
                'asymmetric-2-forward-3-backward',
                'asymmetric-3-forward-2-backward',
            ),
        );
        const { endDistance, startDistance } = junction.transition!.center;
        const middle = junction.pathPoints!.findIndex(({ x }) => x >= 0);

        expect(
            Math.abs(
                junction.pathPoints![middle].x -
                    (junction.pathPoints![0].x +
                        (startDistance + endDistance) / 2),
            ),
        ).toBeLessThan(0.01);
    });

    it('opens a lane faster than it ends one', () => {
        const { junction } = getJoin(
            createNetwork('two-lane', 'four-lane', undefined, {
                speedLimit: 30,
            }),
        );

        expect(getLength(junction, 'right')).toBeCloseTo(8 * LANE);
        expect(getLength(junction, 'left')).toBeCloseTo(15 * LANE);
    });

    it('needs a longer way at a higher speed', () => {
        const lengths = [25, 35, 55].map((speedLimit) => {
            const { junction } = getJoin(
                createNetwork('two-lane', 'four-lane', undefined, {
                    speedLimit,
                }),
            );
            return [getLength(junction, 'left'), getLength(junction, 'right')];
        });

        for (const index of [0, 1]) {
            expect(lengths[1][index]).toBeGreaterThan(lengths[0][index] - 1e-9);
            expect(lengths[2][index]).toBeGreaterThan(lengths[1][index]);
        }
    });

    it('keeps the full width of the wide road', () => {
        const layout = createRoadRenderLayout(
            createNetwork('two-lane', 'four-lane'),
        );

        expect(layout.sections[1].startPoint).toEqual({ x: 0, z: 0 });
        expect(layout.sections[0].endPoint.x).toBeLessThan(-5);
    });

    it('has enough points on a straight road with two points', () => {
        const { points } = getJoin(createNetwork('two-lane', 'four-lane'));

        for (let index: number = 1; index < points.length; index += 1) {
            expect(
                Math.hypot(
                    points[index].x - points[index - 1].x,
                    points[index].z - points[index - 1].z,
                ),
            ).toBeLessThan(0.21);
        }
    });

    it('follows a curved road', () => {
        // The curve starts in the direction of the straight road.
        const network = createNetwork(
            'four-lane',
            'two-lane',
            { x: 24, z: 24 },
            { controlPoint: { x: 24, z: 0 } },
        );
        const { edges, points } = getJoin(network);
        const curve: readonly RoadPoint[] = Array.from(
            { length: 2001 },
            (_, index) => {
                const time: number = index / 2000;
                return { x: 24 * (1 - (1 - time) ** 2), z: 24 * time ** 2 };
            },
        );

        for (const { x, z } of points.filter((point) => point.x > 0)) {
            expect(
                Math.min(
                    ...curve.map((point) =>
                        Math.hypot(point.x - x, point.z - z),
                    ),
                ),
            ).toBeLessThan(0.05);
        }
        for (const offsets of [edges.left, edges.right]) {
            const edge = points.map((_, index) =>
                calculatePathOffsetPoint(points, index, offsets[index]),
            );
            for (let index: number = 2; index < edge.length; index += 1) {
                const turn = [index - 1, index].map((end) =>
                    Math.atan2(
                        edge[end].z - edge[end - 1].z,
                        edge[end].x - edge[end - 1].x,
                    ),
                );
                expect(Math.abs(turn[1] - turn[0])).toBeLessThan(0.15);
            }
        }
    });

    it('uses the wide road when the narrow road is short, and reports a step', () => {
        const createShort = (length: number): RoadJunctionPolygon =>
            getJoin(createNetwork('four-lane', 'two-lane', { x: length, z: 0 }))
                .junction;

        const borrowing = createShort(4);
        expect(getLength(borrowing, 'left')).toBeCloseTo(8 * LANE);
        expect(isTransitionTooShort(borrowing)).toBe(false);

        const network = createNetwork('four-lane', 'two-lane', { x: 2, z: 0 });
        const step = getJoin({
            ...network,
            nodes: network.nodes.map((node) =>
                node.id === 'start'
                    ? { ...node, point: { x: -2, z: 0 } }
                    : node,
            ),
        }).junction;
        expect(isTransitionTooShort(step)).toBe(true);
    });
});
