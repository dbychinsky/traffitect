import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/roads/network';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    resolveVehicleRoutePaths,
    type VehicleRoutePath,
} from '#/traffic/vehicles/routePaths';
import { sampleVehiclePath } from '#/traffic/vehicles/vehiclePath';

const NETWORK: RoadNetwork = {
    nodes: [
        { id: 'west', point: { x: -10, z: 0 } },
        { id: 'center', point: { x: 0, z: 0 } },
        { id: 'east', point: { x: 10, z: 0 } },
    ],
    segments: [
        {
            endNodeId: 'center',
            id: 'west-road',
            profile: 'two-lane',
            startNodeId: 'west',
        },
        {
            endNodeId: 'east',
            id: 'east-road',
            profile: 'two-lane',
            startNodeId: 'center',
        },
    ],
};

describe('vehicle route paths', () => {
    it('keeps the travel heading on a coincident straight connection', () => {
        const graph: LaneGraph = buildLaneGraph(NETWORK);
        const connectionId: string | undefined = graph.connections.find(
            (connection) =>
                connection.sourceLaneId === 'east-road:backward:0' &&
                connection.targetLaneId === 'west-road:backward:0',
        )?.id;

        if (connectionId === undefined) {
            throw new Error('Expected a westbound straight connection');
        }

        const paths: readonly VehicleRoutePath[] = resolveVehicleRoutePaths(
            graph,
            {
                steps: [
                    { id: 'east-road:backward:0', kind: 'lane' },
                    { id: connectionId, kind: 'connection' },
                    { id: 'west-road:backward:0', kind: 'lane' },
                ],
            },
        );

        expect(paths).toHaveLength(3);
        expect(paths[1].metrics.length).toBe(0);
        expect(
            Math.abs(sampleVehiclePath(paths[1].metrics, 0).headingRadians),
        ).toBeCloseTo(Math.PI);
    });

    it('keeps the lane heading on a zero-length lane section', () => {
        const graph: LaneGraph = buildLaneGraph(NETWORK);
        const paths: readonly VehicleRoutePath[] = resolveVehicleRoutePaths(
            graph,
            {
                destination: { distance: 4, laneId: 'east-road:backward:0' },
                start: { distance: 4, laneId: 'east-road:backward:0' },
                steps: [{ id: 'east-road:backward:0', kind: 'lane' }],
            },
        );

        expect(paths).toHaveLength(1);
        expect(paths[0].metrics.length).toBe(0);
        expect(
            Math.abs(sampleVehiclePath(paths[0].metrics, 0).headingRadians),
        ).toBeCloseTo(Math.PI);
    });
});
