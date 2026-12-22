import { describe, expect, it } from 'vitest';
import {
    insertRoadSegment,
    removeRoadSection,
    type RoadNetwork,
    type RoadNode,
    type RoadSegment,
} from '#/roads/network';
import {
    getLaneMovementConfiguration,
    hideLaneUseArrow,
    pruneRoadMarkingConfiguration,
    remapCrosswalkOverridesForSplitSegment,
    restoreAutomaticLaneMovementConfiguration,
    setExplicitLaneMovementConfiguration,
} from '#/roads/markings/roadMarkingConfiguration';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import type { LaneMovementOwner } from '#/traffic/lanes/laneMovementConfiguration';
import {
    findEditableLaneMovementOwner,
    getLaneMovementEditorSelection,
    initializeExplicitLaneConnections,
    setLaneMovementEditorMovements,
    toggleLaneConnection,
    toggleLaneMovementEditorMovement,
} from '#/state/laneMovementEditing';
import { parseRoadNetworkJson } from '#/persistence/roadNetworkFile';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const OWNER: LaneMovementOwner = {
    direction: 'forward',
    laneIndex: 0,
    nodeId: 'center',
    segmentId: 'west-road',
};

describe('lane movement editing', () => {
    it('finds the owner of an incoming lane that has editable movements', () => {
        const graph = buildLaneGraph(createCrossNetwork());

        expect(
            findEditableLaneMovementOwner(graph, 'west-road:forward:0'),
        ).toEqual(OWNER);
        expect(
            findEditableLaneMovementOwner(graph, 'missing:forward:0'),
        ).toBeNull();
        expect(findEditableLaneMovementOwner(graph, null)).toBeNull();
        expect(findEditableLaneMovementOwner(graph, undefined)).toBeNull();
    });

    it('initializes explicit connections without changing the effective lane graph', () => {
        const network = createCrossNetwork();
        const graph = buildLaneGraph(network);
        const configured = expectNetwork(
            initializeExplicitLaneConnections(network, graph, OWNER),
        );
        const before = graph.connections
            .filter(
                (connection) =>
                    connection.sourceLaneId === 'west-road:forward:0',
            )
            .map((connection) => connection.id)
            .sort();
        const after = buildLaneGraph(configured)
            .connections.filter(
                (connection) =>
                    connection.sourceLaneId === 'west-road:forward:0',
            )
            .map((connection) => connection.id)
            .sort();
        expect(after).toEqual(before);
        expect(getLaneMovementConfiguration(configured, OWNER)?.mode).toBe(
            'explicit',
        );
    });

    it('distinguishes two outgoing lanes with the same movement', () => {
        const network = createCrossNetwork();
        const graph = buildLaneGraph(network);
        const candidates = (graph.candidateConnections ?? []).filter(
            (connection) => connection.sourceLaneId === 'west-road:forward:0',
        );
        const pair = candidates.flatMap((first) =>
            candidates
                .filter(
                    (second) =>
                        second.id !== first.id &&
                        second.movement === first.movement &&
                        second.targetLaneId !== first.targetLaneId,
                )
                .map((second) => [first, second] as const),
        )[0];
        expect(pair).toBeDefined();
        if (pair === undefined)
            throw new Error('Expected two candidates of one movement.');
        const target = graph.lanes.find(
            (lane) => lane.id === pair[0].targetLaneId,
        );
        if (target === undefined) throw new Error('Expected target lane.');
        const configured = expectNetwork(
            setExplicitLaneMovementConfiguration(network, OWNER, [
                {
                    direction: target.direction,
                    laneIndex: target.index,
                    segmentId: target.segmentId,
                },
            ]),
        );
        const resolved = buildLaneGraph(configured);
        expect(
            resolved.connections.some(
                (connection) => connection.id === pair[0].id,
            ),
        ).toBe(true);
        expect(
            resolved.connections.some(
                (connection) => connection.id === pair[1].id,
            ),
        ).toBe(false);
        const other = candidates.find(
            (connection) => connection.movement !== pair[0].movement,
        );
        if (other === undefined) throw new Error('Expected another movement.');
        const edited = expectNetwork(
            setLaneMovementEditorMovements(configured, resolved, OWNER, [
                pair[0].movement,
                other.movement,
            ]),
        );
        const editedGraph = buildLaneGraph(edited);
        expect(
            editedGraph.connections.some(
                (connection) => connection.id === pair[0].id,
            ),
        ).toBe(true);
        expect(
            editedGraph.connections.some(
                (connection) => connection.id === pair[1].id,
            ),
        ).toBe(false);
        expect(
            editedGraph.connections.some(
                (connection) => connection.id === other.id,
            ),
        ).toBe(true);
    });

    it('remaps source and destination owners at the original junction after a split', () => {
        const network = createCrossNetwork();
        const configured = expectNetwork(
            setExplicitLaneMovementConfiguration(network, OWNER, [
                {
                    direction: 'forward',
                    laneIndex: 0,
                    segmentId: 'east-road',
                },
            ]),
        );
        const source = network.segments.find(
            (segment) => segment.id === 'west-road',
        );
        const target = network.segments.find(
            (segment) => segment.id === 'east-road',
        );
        if (source === undefined || target === undefined)
            throw new Error('Expected segments.');
        const sourceSplit = remapCrosswalkOverridesForSplitSegment(
            configured.markingConfiguration,
            source,
            [
                createSegment('west-outer', 'west', 'west-split'),
                createSegment('west-inner', 'west-split', 'center'),
            ],
        );
        const bothSplit = remapCrosswalkOverridesForSplitSegment(
            sourceSplit,
            target,
            [
                createSegment('east-inner', 'center', 'east-split'),
                createSegment('east-outer', 'east-split', 'east'),
            ],
        );
        expect(bothSplit?.laneMovements?.[0]).toMatchObject({
            segmentId: 'west-inner',
            destinations: [
                { segmentId: 'east-inner', direction: 'forward', laneIndex: 0 },
            ],
        });
    });

    it('retains source and destination junction ownership through actual road insertions', () => {
        const network = createCrossNetwork();
        const configured = expectNetwork(
            setExplicitLaneMovementConfiguration(network, OWNER, [
                {
                    direction: 'forward',
                    laneIndex: 0,
                    segmentId: 'east-road',
                },
            ]),
        );
        const splitSource = insertRoadSegment(
            configured,
            null,
            { x: -5, z: -20 },
            null,
            { x: -5, z: 20 },
            'two-lane',
        );
        expect(splitSource.success).toBe(true);
        if (!splitSource.success) throw new Error(splitSource.error);
        const splitTarget = insertRoadSegment(
            splitSource.network,
            null,
            { x: 5, z: -20 },
            null,
            { x: 5, z: 20 },
            'two-lane',
        );
        expect(splitTarget.success).toBe(true);
        if (!splitTarget.success) throw new Error(splitTarget.error);
        const configuration =
            splitTarget.network.markingConfiguration?.laneMovements?.[0];
        expect(configuration?.mode).toBe('explicit');
        if (configuration?.mode !== 'explicit')
            throw new Error('Expected explicit configuration.');
        const source = splitTarget.network.segments.find(
            (segment) => segment.id === configuration.segmentId,
        );
        const target = splitTarget.network.segments.find(
            (segment) =>
                segment.id === configuration.destinations[0]?.segmentId,
        );
        expect(source?.endNodeId).toBe('center');
        expect(target?.startNodeId).toBe('center');
    });

    it('does not substitute a deleted destination and reports the unavailable owner', () => {
        const network = createCrossNetwork();
        const configured = expectNetwork(
            setExplicitLaneMovementConfiguration(network, OWNER, [
                {
                    direction: 'forward',
                    laneIndex: 0,
                    segmentId: 'east-road',
                },
            ]),
        );
        const removed = {
            ...configured,
            segments: configured.segments.filter(
                (segment) => segment.id !== 'east-road',
            ),
        };
        const pruned = {
            ...removed,
            markingConfiguration: pruneRoadMarkingConfiguration(removed),
        };
        const graph = buildLaneGraph(pruned);
        expect(
            graph.connections.some(
                (connection) =>
                    connection.sourceLaneId === 'west-road:forward:0',
            ),
        ).toBe(false);
        expect(graph.unavailableMovementConfigurationOwnerKeys).toContain(
            'center:west-road:forward:0',
        );
        expect(graph.unavailableExplicitConnectionKeys).toContain(
            'center:west-road:forward:0->east-road:forward:0',
        );
        expect(
            parseRoadNetworkJson(JSON.stringify(pruned)).markingConfiguration,
        ).toEqual(pruned.markingConfiguration);
    });

    it('preserves an unavailable destination when road removal disconnects its junction', () => {
        const network = createCrossNetwork();
        const configured = expectNetwork(
            setExplicitLaneMovementConfiguration(network, OWNER, [
                {
                    direction: 'forward',
                    laneIndex: 0,
                    segmentId: 'east-road',
                },
            ]),
        );
        const result = removeRoadSection(
            configured,
            'east-road',
            { x: 0, z: 0 },
            6,
        );
        expect(result.success).toBe(true);
        if (!result.success) throw new Error(result.error);
        const graph = buildLaneGraph(result.network);
        expect(graph.unavailableExplicitConnectionKeys).toContain(
            'center:west-road:forward:0->east-road:forward:0',
        );
        expect(
            graph.connections.some(
                (connection) =>
                    connection.sourceLaneId === 'west-road:forward:0',
            ),
        ).toBe(false);
    });

    it('toggles one validated outgoing lane and round-trips the explicit set', () => {
        const network = createCrossNetwork();
        const graph = buildLaneGraph(network);
        const sourceId = 'west-road:forward:0';
        const candidates = (graph.candidateConnections ?? []).filter(
            (connection) => connection.sourceLaneId === sourceId,
        );
        const automatic = graph.connections.filter(
            (connection) => connection.sourceLaneId === sourceId,
        );
        const candidate = candidates.find(
            (connection) =>
                !automatic.some((item) => item.id === connection.id),
        );
        expect(candidate).toBeDefined();
        if (candidate === undefined) {
            throw new Error('Expected an available non-automatic connection.');
        }
        const lane = graph.lanes.find(
            (item) => item.id === candidate.targetLaneId,
        );
        if (lane === undefined) {
            throw new Error('Expected the target lane.');
        }
        const destination = {
            direction: lane.direction,
            laneIndex: lane.index,
            segmentId: lane.segmentId,
        };
        const configured = expectNetwork(
            toggleLaneConnection(network, graph, OWNER, destination),
        );
        const resolved = buildLaneGraph(configured);
        const resolvedIds = resolved.connections
            .filter((connection) => connection.sourceLaneId === sourceId)
            .map((connection) => connection.id);
        expect(resolvedIds).toContain(candidate.id);
        for (const connection of automatic) {
            expect(resolvedIds).toContain(connection.id);
        }
        expect(parseRoadNetworkJson(JSON.stringify(configured))).toEqual({
            ...configured,
            trafficSigns: [],
        });
        const route = findShortestRoute(
            resolved,
            { laneId: sourceId, distance: 0 },
            { laneId: lane.id, distance: 1 },
        );
        expect(route.success).toBe(true);
        const restored = expectNetwork(
            toggleLaneConnection(configured, resolved, OWNER, destination),
        );
        expect(
            buildLaneGraph(restored).connections.some(
                (connection) => connection.id === candidate.id,
            ),
        ).toBe(false);
        const afterRemoval = findShortestRoute(
            buildLaneGraph(restored),
            { laneId: sourceId, distance: 0 },
            { laneId: lane.id, distance: 1 },
        );
        if (afterRemoval.success) {
            expect(
                afterRemoval.route.steps.some(
                    (step) => step.id === candidate.id,
                ),
            ).toBe(false);
        }
    });

    it('keeps a hidden arrow hidden when toggling a connection and restoring automatic mode', () => {
        const network = expectNetwork(
            hideLaneUseArrow(createCrossNetwork(), OWNER),
        );
        const graph = buildLaneGraph(network);
        const candidate = (graph.candidateConnections ?? []).find(
            (connection) =>
                connection.sourceLaneId === 'west-road:forward:0' &&
                !graph.connections.some((item) => item.id === connection.id),
        );
        const lane = graph.lanes.find(
            (item) => item.id === candidate?.targetLaneId,
        );
        if (lane === undefined) throw new Error('Expected target lane.');
        const configured = expectNetwork(
            toggleLaneConnection(network, graph, OWNER, {
                direction: lane.direction,
                laneIndex: lane.index,
                segmentId: lane.segmentId,
            }),
        );
        expect(
            getLaneMovementConfiguration(configured, OWNER)?.arrowVisibility,
        ).toBe('hidden');
        const restored = expectNetwork(
            restoreAutomaticLaneMovementConfiguration(configured, OWNER),
        );
        expect(getLaneMovementConfiguration(restored, OWNER)).toMatchObject({
            mode: 'automatic',
            arrowVisibility: 'hidden',
        });
        expect(buildLaneGraph(restored).connections).toEqual(
            buildLaneGraph(network).connections,
        );
    });

    it('rejects invalid candidates and prevents removal of the final valid connection', () => {
        const network = createCrossNetwork();
        const graph = buildLaneGraph(network);
        expect(
            toggleLaneConnection(network, graph, OWNER, {
                direction: 'forward',
                laneIndex: 0,
                segmentId: 'missing',
            }),
        ).toBeNull();
        const effective = graph.connections.filter(
            (connection) => connection.sourceLaneId === 'west-road:forward:0',
        );
        let current = network;
        for (const connection of effective.slice(0, -1)) {
            const currentGraph = buildLaneGraph(current);
            const lane = currentGraph.lanes.find(
                (item) => item.id === connection.targetLaneId,
            );
            if (lane === undefined) throw new Error('Expected target lane.');
            current = expectNetwork(
                toggleLaneConnection(current, currentGraph, OWNER, {
                    direction: lane.direction,
                    laneIndex: lane.index,
                    segmentId: lane.segmentId,
                }),
            );
        }
        const currentGraph = buildLaneGraph(current);
        const last = effective.at(-1);
        const lane = currentGraph.lanes.find(
            (item) => item.id === last?.targetLaneId,
        );
        if (lane === undefined) throw new Error('Expected final target lane.');
        expect(
            toggleLaneConnection(current, currentGraph, OWNER, {
                direction: lane.direction,
                laneIndex: lane.index,
                segmentId: lane.segmentId,
            }),
        ).toBeNull();
    });

    it('records explicit changes in editor undo and redo', () => {
        const network = createCrossNetwork();
        const graph = buildLaneGraph(network);
        const candidate = (graph.candidateConnections ?? []).find(
            (connection) =>
                connection.sourceLaneId === 'west-road:forward:0' &&
                !graph.connections.some(
                    (current) => current.id === connection.id,
                ),
        );
        const lane = graph.lanes.find(
            (item) => item.id === candidate?.targetLaneId,
        );
        if (lane === undefined) throw new Error('Expected a candidate lane.');
        useRoadEditorStore.setState({
            network,
            undoStack: [],
            redoStack: [],
            isLaneMovementToolActive: true,
            selectedLaneMovementOwner: OWNER,
        });
        useRoadEditorStore.getState().toggleLaneConnection({
            direction: lane.direction,
            laneIndex: lane.index,
            segmentId: lane.segmentId,
        });
        const configured = useRoadEditorStore.getState().network;
        expect(configured).not.toBe(network);
        useRoadEditorStore.getState().undo();
        expect(useRoadEditorStore.getState().network).toBe(network);
        useRoadEditorStore.getState().redo();
        expect(useRoadEditorStore.getState().network).toBe(configured);
    });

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
