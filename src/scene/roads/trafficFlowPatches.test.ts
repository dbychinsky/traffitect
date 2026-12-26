import { describe, expect, it } from 'vitest';
import { getRoadProfileDescriptor, type RoadProfile } from '#/roads/model';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import { createRoadRenderLayout, getRoadWidth } from '#/roads/roadGeometry';
import { createRoadStripGeometry } from '#/scene/roads/roadRenderGeometry';
import {
    createTrafficFlowPatches,
    type TrafficFlowPatch,
} from '#/scene/roads/trafficFlowPatches';

describe('createTrafficFlowPatches', () => {
    it.each<RoadProfile>([
        'two-lane',
        'asymmetric-1-forward-2-backward',
        'one-way-two-lane',
    ])('covers the rounded ends of a %s road exactly once', (profile) => {
        const patches = createPatches([
            createSegment('road', 'west', 'middle', profile),
        ]);
        const caps = patches.filter(({ key }) => /:(start|end)$/.test(key));
        const { pavedWidth } = getRoadProfileDescriptor(profile);
        const area: number = caps.reduce((sum, cap) => sum + getArea(cap), 0);

        expect(area / (Math.PI * (pavedWidth / 2) ** 2)).toBeCloseTo(1, 1);
        // Every point lies beyond the road, never on its strip.
        for (const cap of caps) {
            const isStart: boolean = cap.key.endsWith('start');
            for (const [x] of getTriangles(cap).flat()) {
                if (isStart) expect(x).toBeLessThanOrEqual(-20 + 1e-4);
                else expect(x).toBeGreaterThanOrEqual(-1e-4);
            }
        }
    });

    it.each([
        ['same drawing direction', 'middle', 'north'],
        ['opposite drawing directions', 'north', 'middle'],
    ])('continues road colours across a bend with the %s', (_, start, end) => {
        const patches = createPatches([
            createSegment('first', 'west', 'middle', 'two-lane'),
            createSegment('second', start, end, 'two-lane'),
        ]);
        const joins = patches.filter(({ key }) => key.startsWith('join:'));
        expect(joins).toHaveLength(4);

        // Each half meets the strip of its own road and direction.
        for (const join of joins) {
            const road = patches.find(
                ({ key }) => key === `${join.source.id}:road`,
            );
            if (road === undefined) throw new Error('Expected a road strip.');
            const roadPoints = getTriangles(road).flat();
            // On the wrong side, only points at the divider would be shared.
            const shared = getTriangles(join)
                .flat()
                .filter((point) =>
                    roadPoints.some((other) => getDistance(point, other) < 0.1),
                );
            const sharedWidth: number = Math.max(
                ...shared.flatMap((point) =>
                    shared.map((other) => getDistance(point, other)),
                ),
            );
            expect(sharedWidth).toBeGreaterThan(0.5);
        }
    });

    it.each<[RoadProfile, RoadProfile]>([
        ['two-lane', 'four-lane'],
        ['one-way-two-lane', 'two-lane'],
    ])('covers the join of a %s and a %s road once', (first, second) => {
        const segments = [
            createSegment('first', 'west', 'middle', first),
            createSegment('second', 'middle', 'north', second),
        ];
        const [junction] = createRoadRenderLayout(
            createNetwork(segments),
        ).junctions;
        if (junction.pathPoints === null) throw new Error('Expected a join.');
        const surface = createRoadStripGeometry(
            junction.pathPoints,
            getRoadWidth(first),
            0,
            getRoadWidth(second),
        );
        const joinArea: number = createPatches(segments)
            .filter(({ key }) => key.startsWith('join:'))
            .reduce((sum, patch) => sum + getArea(patch), 0);

        expect(joinArea / getArea({ geometry: surface })).toBeCloseTo(1, 1);
    });

    it('gives an intersection its own colour source', () => {
        const patches = createPatches([
            createSegment('first', 'west', 'middle', 'two-lane'),
            createSegment('second', 'middle', 'north', 'two-lane'),
            createSegment('third', 'middle', 'east', 'two-lane'),
        ]);

        expect(
            patches
                .filter(({ source }) => source.kind === 'intersection')
                .map(({ source }) => source.id),
        ).toEqual(['middle']);
    });
});

function createPatches(
    segments: readonly RoadSegment[],
): readonly TrafficFlowPatch[] {
    return createTrafficFlowPatches(
        createRoadRenderLayout(createNetwork(segments)),
    );
}

function createNetwork(segments: readonly RoadSegment[]): RoadNetwork {
    const nodeIds = new Set(
        segments.flatMap(({ endNodeId, startNodeId }) => [
            startNodeId,
            endNodeId,
        ]),
    );
    return {
        nodes: [
            { id: 'west', point: { x: -20, z: 0 } },
            { id: 'middle', point: { x: 0, z: 0 } },
            { id: 'north', point: { x: 0, z: -20 } },
            { id: 'east', point: { x: 20, z: 0 } },
        ].filter(({ id }) => nodeIds.has(id)),
        segments,
    };
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: RoadProfile,
): RoadSegment {
    return { endNodeId, id, profile, startNodeId };
}

type Vertex = readonly [number, number];

function getDistance([x, z]: Vertex, [otherX, otherZ]: Vertex): number {
    return Math.hypot(x - otherX, z - otherZ);
}

/** Reads only the triangles that are drawn. */
function getTriangles({
    geometry,
}: Pick<TrafficFlowPatch, 'geometry'>): readonly Vertex[][] {
    const positions = geometry.getAttribute('position');
    const indices = [...(geometry.getIndex()?.array ?? [])].slice(
        geometry.drawRange.start,
        geometry.drawRange.start + geometry.drawRange.count,
    );
    return Array.from({ length: indices.length / 3 }, (_, triangle) =>
        indices
            .slice(triangle * 3, triangle * 3 + 3)
            .map((index): Vertex => [
                positions.getX(index),
                positions.getZ(index),
            ]),
    );
}

function getArea(patch: Pick<TrafficFlowPatch, 'geometry'>): number {
    return getTriangles(patch).reduce(
        (sum, [a, b, c]) =>
            sum +
            Math.abs(
                (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]),
            ) /
                2,
        0,
    );
}
