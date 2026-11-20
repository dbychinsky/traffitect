import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadSegment } from '#/roads/network';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { findExitLaneEndpoints } from '#/traffic/routing/laneEndpoints';
import { createDetourVehicleRoute, findVehicleDetour } from './vehicleDetour';

const NODES = [
    { id: 'west', point: { x: -10, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'north', point: { x: 0, z: 10 } },
    { id: 'south', point: { x: 0, z: -10 } },
] as const;

describe('findVehicleDetour', () => {
    it('keeps the original destination when another route reaches it', () => {
        const graph: LaneGraph = createTJunctionGraph();
        const exitLanes = findExitLaneEndpoints(graph);
        const direct = findVehicleDetour(graph, {
            avoidedConnectionIds: new Set(),
            current: { distance: 0, laneId: 'west-road:forward:0' },
            destination: { distance: 5, laneId: 'east-road:forward:0' },
            exitLanes,
        });

        expect(direct?.destination.laneId).toBe('east-road:forward:0');
    });

    it('drives to another exit when the destination needs the avoided turn', () => {
        const graph: LaneGraph = createTJunctionGraph();
        const exitLanes = findExitLaneEndpoints(graph);
        const direct = findVehicleDetour(graph, {
            avoidedConnectionIds: new Set(),
            current: { distance: 0, laneId: 'west-road:forward:0' },
            destination: { distance: 5, laneId: 'east-road:forward:0' },
            exitLanes,
        });
        const avoidedConnectionId: string = direct?.steps[1].id ?? '';
        const detour = findVehicleDetour(graph, {
            avoidedConnectionIds: new Set([avoidedConnectionId]),
            current: { distance: 0, laneId: 'west-road:forward:0' },
            destination: { distance: 5, laneId: 'east-road:forward:0' },
            exitLanes,
        });

        expect(avoidedConnectionId).not.toBe('');
        expect(detour).not.toBeNull();
        expect(detour?.steps[1].id).not.toBe(avoidedConnectionId);
        expect(detour?.destination.laneId).toBe('north-road:forward:0');
    });

    it('returns null when every turn from the lane is avoided', () => {
        const graph: LaneGraph = createTJunctionGraph();
        const detour = findVehicleDetour(graph, {
            avoidedConnectionIds: new Set(
                graph.connections
                    .filter(
                        (connection) =>
                            connection.sourceLaneId === 'west-road:forward:0',
                    )
                    .map((connection) => connection.id),
            ),
            current: { distance: 0, laneId: 'west-road:forward:0' },
            destination: { distance: 5, laneId: 'east-road:forward:0' },
            exitLanes: findExitLaneEndpoints(graph),
        });

        expect(detour).toBeNull();
    });
});

describe('createDetourVehicleRoute', () => {
    it('keeps the first lane offset and the route destination', () => {
        const route = createDetourVehicleRoute(
            {
                destination: { distance: 5, laneId: 'b' },
                distance: 9,
                start: { distance: 3, laneId: 'a' },
                steps: [
                    { id: 'a', kind: 'lane' },
                    { id: 'c', kind: 'connection' },
                    { id: 'b', kind: 'lane' },
                ],
            },
            1.5,
        );

        expect(route.start).toEqual({ distance: 1.5, laneId: 'a' });
        expect(route.destination).toEqual({ distance: 5, laneId: 'b' });
        expect(route.steps).toHaveLength(3);
    });
});

function createTJunctionGraph(): LaneGraph {
    return buildLaneGraph({
        nodes: NODES,
        segments: [
            createSegment('west-road', 'west', 'center'),
            createSegment('north-road', 'center', 'north'),
            createSegment('east-road', 'center', 'east'),
        ],
    });
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: RoadProfile = 'two-lane',
    controlPoint?: RoadPoint,
): RoadSegment {
    return {
        id,
        startNodeId,
        endNodeId,
        profile,
        ...(controlPoint === undefined ? {} : { controlPoint }),
    };
}
