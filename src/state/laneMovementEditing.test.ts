import { describe, expect, it } from 'vitest';
import type { RoadNetwork, RoadNode, RoadSegment } from '#/roads/network';
import {
    getLaneMovementConfiguration,
    hideLaneUseArrow,
    restoreAutomaticLaneMovementConfiguration,
} from '#/roads/markings/roadMarkingConfiguration';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import type { LaneMovementOwner } from '#/traffic/lanes/laneMovementConfiguration';
import {
    getLaneMovementEditorSelection,
    setLaneMovementEditorMovements,
    toggleLaneMovementEditorMovement,
} from '#/state/laneMovementEditing';

const OWNER: LaneMovementOwner = {
    direction: 'forward',
    laneIndex: 0,
    nodeId: 'center',
    segmentId: 'west-road',
};

describe('lane movement editing', () => {
    it('uses a custom selection instead of automatic lane assignment', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const selection = getLaneMovementEditorSelection(graph, OWNER);

        expect(selection.availableMovements).toContain('left');

        const configuredNetwork: RoadNetwork | null =
            setLaneMovementEditorMovements(network, graph, OWNER, ['left']);

        expect(configuredNetwork).not.toBeNull();
        const configuredGraph: LaneGraph = buildLaneGraph(
            expectNetwork(configuredNetwork),
        );

        expect(
            configuredGraph.connections
                .filter(
                    (connection) =>
                        connection.sourceLaneId === 'west-road:forward:0',
                )
                .every((connection) => connection.movement === 'left'),
        ).toBe(true);
        expect(
            configuredGraph.excludedByMovementRestrictionConnectionIds,
        ).not.toHaveLength(0);
    });

    it('retains restrictions while the arrow is hidden', () => {
        const network: RoadNetwork = createCustomLeftTurnNetwork();
        const hiddenNetwork: RoadNetwork | null = hideLaneUseArrow(
            network,
            OWNER,
        );

        expect(hiddenNetwork).not.toBeNull();
        const configuration = getLaneMovementConfiguration(
            expectNetwork(hiddenNetwork),
            OWNER,
        );

        expect(configuration).toMatchObject({
            allowedMovements: ['left'],
            arrowVisibility: 'hidden',
            mode: 'custom',
        });
        expect(
            buildLaneGraph(expectNetwork(hiddenNetwork))
                .connections.filter(
                    (connection) =>
                        connection.sourceLaneId === 'west-road:forward:0',
                )
                .every((connection) => connection.movement === 'left'),
        ).toBe(true);
    });

    it('does not allow a custom lane to have no legal movement', () => {
        const network: RoadNetwork = createCustomLeftTurnNetwork();
        const graph: LaneGraph = buildLaneGraph(network);

        expect(
            toggleLaneMovementEditorMovement(network, graph, OWNER, 'left'),
        ).toBeNull();
    });

    it('restores automatic lane assignment without forcing arrow visibility', () => {
        const network: RoadNetwork = createCustomLeftTurnNetwork();
        const hiddenNetwork: RoadNetwork = expectNetwork(
            hideLaneUseArrow(network, OWNER),
        );
        const restoredNetwork: RoadNetwork | null =
            restoreAutomaticLaneMovementConfiguration(hiddenNetwork, OWNER);

        expect(restoredNetwork).not.toBeNull();
        expect(
            getLaneMovementConfiguration(expectNetwork(restoredNetwork), OWNER),
        ).toMatchObject({
            arrowVisibility: 'hidden',
            mode: 'automatic',
        });
    });
});

function createCustomLeftTurnNetwork(): RoadNetwork {
    const network: RoadNetwork = createCrossNetwork();
    const graph: LaneGraph = buildLaneGraph(network);
    const configuredNetwork: RoadNetwork | null =
        setLaneMovementEditorMovements(network, graph, OWNER, ['left']);

    return expectNetwork(configuredNetwork);
}

function createCrossNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
            { id: 'south', point: { x: 0, z: -10 } },
        ] satisfies readonly RoadNode[],
        segments: [
            createSegment('west-road', 'west', 'center'),
            createSegment('east-road', 'center', 'east'),
            createSegment('north-road', 'center', 'north'),
            createSegment('south-road', 'center', 'south'),
        ],
    };
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
): RoadSegment {
    return {
        endNodeId,
        id,
        profile: 'four-lane',
        startNodeId,
    };
}

function expectNetwork(network: RoadNetwork | null): RoadNetwork {
    if (network === null) {
        throw new Error('Expected lane movement configuration to be valid.');
    }

    return network;
}
