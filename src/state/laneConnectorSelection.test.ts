import { afterEach, describe, expect, it } from 'vitest';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { findLaneConnectorSelection } from '#/state/laneConnectorSelection';
import { applyLaneConnectorSelection } from '#/state/laneConnectorActions';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('lane connector selection', () => {
    afterEach(() => {
        useLaneConnectorStore.getState().deactivate();
    });

    it('selects a junction and incoming and outgoing endpoints', () => {
        const network = createNetwork();
        const graph = buildLaneGraph(network);
        const junction = findLaneConnectorSelection(
            network,
            graph,
            null,
            null,
            { x: 0, z: 0 },
        );
        expect(junction).toEqual({ kind: 'junction', nodeId: 'center' });
        const candidate = graph.candidateConnections?.find(
            (connection) => connection.sourceLaneId === 'west-road:forward:0',
        );
        const source = graph.lanes.find(
            (lane) => lane.id === candidate?.sourceLaneId,
        );
        const destination = graph.lanes.find(
            (lane) => lane.id === candidate?.targetLaneId,
        );
        if (source === undefined || destination === undefined) {
            throw new Error('Expected candidate lanes.');
        }
        const sourcePoint = source.centerline.at(-1);
        if (sourcePoint === undefined)
            throw new Error('Expected source endpoint.');
        expect(
            findLaneConnectorSelection(
                network,
                graph,
                'center',
                null,
                sourcePoint,
            ),
        ).toMatchObject({ kind: 'incoming', lane: { id: source.id } });
        const owner = {
            direction: source.direction,
            laneIndex: source.index,
            nodeId: 'center',
            segmentId: source.segmentId,
        };
        expect(
            findLaneConnectorSelection(
                network,
                graph,
                'center',
                owner,
                destination.centerline[0],
            ),
        ).toMatchObject({ kind: 'outgoing', lane: { id: destination.id } });
    });

    it('only offers junctions with validated candidate trajectories', () => {
        const network = createNetwork();
        const graph = buildLaneGraph(network);

        expect(
            findLaneConnectorSelection(
                network,
                { ...graph, candidateTrajectories: [] },
                null,
                null,
                { x: 0, z: 0 },
            ),
        ).toBeNull();
    });

    it('applies a confirmed connection change through editor history', () => {
        const network = createNetwork();
        const graph = buildLaneGraph(network);
        const candidate = graph.candidateConnections?.find(
            (connection) =>
                connection.sourceLaneId === 'west-road:forward:0' &&
                !graph.connections.some(
                    (current) => current.id === connection.id,
                ),
        );
        const source = graph.lanes.find(
            (lane) => lane.id === candidate?.sourceLaneId,
        );
        const destination = graph.lanes.find(
            (lane) => lane.id === candidate?.targetLaneId,
        );
        if (source === undefined || destination === undefined) {
            throw new Error('Expected candidate lanes.');
        }
        useRoadEditorStore.setState({ network, undoStack: [], redoStack: [] });
        useLaneConnectorStore.getState().activate();
        applyLaneConnectorSelection({ kind: 'junction', nodeId: 'center' });
        applyLaneConnectorSelection({ kind: 'incoming', lane: source });
        applyLaneConnectorSelection({ kind: 'outgoing', lane: destination });
        expect(
            buildLaneGraph(useRoadEditorStore.getState().network).connections,
        ).toContainEqual(candidate);
        useRoadEditorStore.getState().undo();
        expect(useRoadEditorStore.getState().network).toBe(network);
    });
});

function createNetwork(): RoadNetwork {
    const segment = (
        id: string,
        startNodeId: string,
        endNodeId: string,
    ): RoadSegment => ({
        id,
        startNodeId,
        endNodeId,
        profile: 'four-lane',
    });
    return {
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
            { id: 'south', point: { x: 0, z: -10 } },
        ],
        segments: [
            segment('west-road', 'west', 'center'),
            segment('east-road', 'center', 'east'),
            segment('north-road', 'center', 'north'),
            segment('south-road', 'center', 'south'),
        ],
    };
}
