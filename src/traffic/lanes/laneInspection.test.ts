import { describe, expect, it } from 'vitest';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import {
    buildLaneGraph,
    type LaneGraph,
    type Lane,
    type LaneConnection,
} from '#/traffic/lanes/laneGraph';
import {
    createLaneInspectionSelection,
    findClosestLane,
    findClosestLanePosition,
    type LaneInspectionSelection,
} from '#/traffic/lanes/laneInspection';

const NODES = [
    { id: 'west', point: { x: -10, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'north', point: { x: 0, z: 10 } },
    { id: 'south', point: { x: 0, z: -10 } },
] as const;

describe('lane inspection', () => {
    it('selects the closest lane on straight two-way roads', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([createSegment('road', 'west', 'east', 'two-lane')]),
        );

        expect(findClosestLane(graph.lanes, { x: 0, z: 0.3 })).toBe(
            'road:forward:0',
        );
        expect(findClosestLane(graph.lanes, { x: 0, z: -0.3 })).toBe(
            'road:backward:0',
        );
        expect(findClosestLane(graph.lanes, { x: 0, z: 0 })).toBeNull();
    });

    it('selects curved lanes by distance to their actual centerline', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('curve', 'west', 'east', 'two-lane', {
                    x: 0,
                    z: 5,
                }),
            ]),
        );
        const curvedLane: Lane | undefined = graph.lanes.find(
            (lane) => lane.id === 'curve:forward:0',
        );

        if (curvedLane === undefined) {
            throw new Error('Expected curved lane');
        }

        const centerlinePoint: RoadPoint = curvedLane.centerline[2];

        expect(
            findClosestLane(graph.lanes, {
                x: centerlinePoint.x + 0.01,
                z: centerlinePoint.z,
            }),
        ).toBe(curvedLane.id);
    });

    it('projects a routing endpoint onto a directed lane centerline', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([createSegment('road', 'west', 'east')]),
        );

        expect(findClosestLanePosition(graph.lanes, { x: 0, z: 0.3 })).toEqual({
            distance: 10,
            laneId: 'road:forward:0',
            point: { x: 0, z: 0.3125 },
        });
    });

    it('returns only the hovered lane outgoing connections and destinations', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
                createSegment('south-road', 'center', 'south'),
            ]),
        );
        const selection: LaneInspectionSelection =
            createLaneInspectionSelection(graph, 'west-road:forward:0');
        const expectedConnections: LaneConnection[] = graph.connections.filter(
            (connection) => connection.sourceLaneId === 'west-road:forward:0',
        );

        expect(selection.outgoingConnectionIds).toEqual(
            expectedConnections.map((connection) => connection.id),
        );
        expect(selection.destinationLaneIds).toEqual(
            expectedConnections.map((connection) => connection.targetLaneId),
        );
        expect(selection.outgoingTrajectoryIds).toEqual(
            graph.trajectories
                .filter((trajectory) =>
                    selection.outgoingConnectionIds.includes(
                        trajectory.connectionId,
                    ),
                )
                .map((trajectory) => trajectory.connectionId),
        );
        expect(
            selection.outgoingConnectionIds.every((connectionId) =>
                graph.connections.some(
                    (connection) =>
                        connection.id === connectionId &&
                        connection.sourceLaneId === 'west-road:forward:0',
                ),
            ),
        ).toBe(true);
    });

    it('returns no trajectories for a lane without outgoing connections', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([createSegment('dead-end', 'west', 'center')]),
        );

        expect(
            createLaneInspectionSelection(graph, 'dead-end:forward:0'),
        ).toEqual({
            hoveredLaneId: 'dead-end:forward:0',
            destinationLaneIds: [],
            outgoingConnectionIds: [],
            outgoingTrajectoryIds: [],
        });
    });

    it('keeps one-way source lanes and two-way destinations aligned', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('one-way', 'west', 'center', 'one-way-two-lane'),
                createSegment('two-way', 'center', 'east', 'two-lane'),
            ]),
        );
        const sourceLaneIds: string[] = graph.lanes
            .filter((lane) => lane.segmentId === 'one-way')
            .map((lane) => lane.id);

        expect(sourceLaneIds).toEqual([
            'one-way:forward:0',
            'one-way:forward:1',
        ]);
        expect(
            createLaneInspectionSelection(graph, sourceLaneIds[0])
                .destinationLaneIds,
        ).toEqual(['two-way:forward:0']);
    });

    it('switches between closely spaced opposing lanes', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([createSegment('road', 'west', 'east')]),
        );

        const forwardLaneId: string | null = findClosestLane(graph.lanes, {
            x: 0,
            z: 0.3,
        });
        const backwardLaneId: string | null = findClosestLane(graph.lanes, {
            x: 0,
            z: -0.3,
        });

        expect(forwardLaneId).toBe('road:forward:0');
        expect(backwardLaneId).toBe('road:backward:0');
        expect(forwardLaneId).not.toBe(backwardLaneId);
    });
});

function createNetwork(segments: readonly RoadSegment[]): RoadNetwork {
    return { nodes: NODES, segments };
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: RoadSegment['profile'] = 'two-lane',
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
