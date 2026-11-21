import { describe, expect, it } from 'vitest';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { createDemoVehicleRoute } from '#/traffic/vehicles/demoRoute';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';

const NODES = [
    { id: 'west', point: { x: -10, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'north', point: { x: 0, z: 10 } },
    { id: 'far-east', point: { x: 20, z: 10 } },
    { id: 'far-north', point: { x: -10, z: 10 } },
] as const;

describe('createDemoVehicleRoute', () => {
    it('returns no route without a directed lane', () => {
        expect(
            createDemoVehicleRoute(buildLaneGraph(createNetwork([]))),
        ).toBeNull();
    });

    it('prefers a route with two consecutive permitted connections', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('north-road', 'center', 'north'),
                createSegment('west-road', 'west', 'center'),
                createSegment('north-west-road', 'west', 'far-north'),
            ]),
        );
        const route: VehicleRoute | null = createDemoVehicleRoute(graph);

        expect(
            route?.steps.filter((step) => step.kind === 'connection'),
        ).toHaveLength(2);
    });

    it('prefers the authored start-to-end direction for equal routes', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([createSegment('west-road', 'west', 'center')]),
        );

        expect(createDemoVehicleRoute(graph)?.steps[0]).toEqual({
            id: 'west-road:forward:0',
            kind: 'lane',
        });
    });

    it('excludes connections with unresolved trajectories', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('north-road', 'center', 'north'),
            ]),
        );
        const blockedConnectionId: string = graph.connections[0].id;
        const invalidGraph: LaneGraph = {
            ...graph,
            trajectories: [],
            trajectoryIssues: [
                {
                    connectionId: blockedConnectionId,
                    reason: 'invalid-lane-tangent',
                },
            ],
        };

        expect(createDemoVehicleRoute(invalidGraph)?.steps).not.toContainEqual({
            id: blockedConnectionId,
            kind: 'connection',
        });
    });
});

function createNetwork(segments: readonly RoadSegment[]): RoadNetwork {
    return { nodes: NODES, segments };
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
): RoadSegment {
    return { id, startNodeId, endNodeId, profile: 'two-lane' };
}
