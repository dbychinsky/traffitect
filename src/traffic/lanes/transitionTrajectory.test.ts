import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import {
    createRoadRenderLayout,
    findFirstVehiclePavementViolation,
} from '#/roads/roadGeometry';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';

function createNetwork(
    first: RoadProfile,
    second: RoadProfile,
    isCurved: boolean,
): RoadNetwork {
    return {
        nodes: [
            { id: 'start', point: { x: -40, z: 0 } },
            { id: 'middle', point: { x: 0, z: 0 } },
            { id: 'end', point: isCurved ? { x: 24, z: 24 } : { x: 40, z: 0 } },
        ],
        segments: [
            {
                endNodeId: 'middle',
                id: 'first',
                profile: first,
                startNodeId: 'start',
            },
            {
                ...(isCurved ? { controlPoint: { x: 24, z: 0 } } : {}),
                endNodeId: 'end',
                id: 'second',
                profile: second,
                startNodeId: 'middle',
            },
        ],
    };
}

function getTurns(points: readonly RoadPoint[]): readonly number[] {
    const headings = points
        .slice(1)
        .map((point, index) =>
            Math.atan2(point.z - points[index].z, point.x - points[index].x),
        );

    return headings
        .slice(1)
        .map((heading, index) =>
            Math.abs(
                Math.atan2(
                    Math.sin(heading - headings[index]),
                    Math.cos(heading - headings[index]),
                ),
            ),
        );
}

describe('lanes through a road transition', () => {
    it.each<[RoadProfile, RoadProfile, boolean]>([
        ['two-lane', 'four-lane', false],
        ['four-lane', 'two-lane', false],
        ['two-lane', 'four-lane', true],
        ['four-lane', 'two-lane', true],
        ['two-lane', 'asymmetric-2-forward-1-backward', false],
        ['two-lane', 'asymmetric-1-forward-2-backward', false],
        ['one-way-two-lane', 'one-way-four-lane', false],
    ])(
        'leads every lane from %s to %s on the pavement (curved: %s)',
        (first, second, isCurved) => {
            const network = createNetwork(first, second, isCurved);
            const graph: LaneGraph = buildLaneGraph(network);
            const layout = createRoadRenderLayout(network);
            const lanes = new Map(graph.lanes.map((lane) => [lane.id, lane]));

            expect(graph.trajectoryIssues).toEqual([]);
            expect(graph.trajectories).toHaveLength(graph.connections.length);
            for (const connection of graph.connections) {
                const { points } = graph.trajectories.find(
                    ({ connectionId }) => connectionId === connection.id,
                )!;
                const way: readonly RoadPoint[] = [
                    ...lanes
                        .get(connection.sourceLaneId)!
                        .centerline.slice(-2, -1),
                    ...points,
                    ...lanes
                        .get(connection.targetLaneId)!
                        .centerline.slice(1, 2),
                ];

                expect(
                    findFirstVehiclePavementViolation(
                        layout,
                        points,
                        0.8,
                        0.34,
                    ),
                ).toBeNull();
                // No corner, also not at the two lanes.
                expect(Math.max(...getTurns(way))).toBeLessThan(0.15);
            }
        },
    );
});
