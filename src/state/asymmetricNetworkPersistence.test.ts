import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    ASYMMETRIC_ROAD_PROFILES,
    connectRoad,
    createAngledFourWayNetwork,
    createAsymmetricTJunctionNetwork,
    createCurvedAsymmetricNetwork,
    createMixedFourWayNetwork,
    createStraightAsymmetricNetwork,
} from '#/roads/asymmetricNetwork.fixture';
import { createRoadNetwork, type RoadNetwork } from '#/roads/network';
import { parseRoadNetworkJson } from '#/persistence/roadNetworkFile';
import { exportRoadNetworkJson } from '#/state/devNetworkExport';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';

const ALLOW_ASYMMETRIC = { allowAsymmetricProfiles: true } as const;

function roundTrip(network: RoadNetwork): RoadNetwork {
    useRoadEditorStore.setState({ network });

    return parseRoadNetworkJson(exportRoadNetworkJson(), ALLOW_ASYMMETRIC);
}

function createTJunctionWithLaneMovements(
    laneIndex: number,
    segmentId: string,
    direction: 'backward' | 'forward',
): string {
    const network: RoadNetwork = createAsymmetricTJunctionNetwork();

    return JSON.stringify({
        ...network,
        markingConfiguration: {
            crosswalks: [],
            laneMovements: [
                {
                    allowedMovements: ['left', 'straight'],
                    arrowVisibility: 'visible',
                    direction,
                    laneIndex,
                    mode: 'custom',
                    nodeId: 'node-2',
                    segmentId,
                },
            ],
        },
    });
}

describe('asymmetric road network persistence', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({ network: createRoadNetwork() });
    });

    afterEach(() => {
        useRoadEditorStore.setState({ network: createRoadNetwork() });
    });

    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'rejects %s on the public import until the editor supports it',
        (profile) => {
            const json: string = JSON.stringify(
                createStraightAsymmetricNetwork(profile),
            );

            expect(() => parseRoadNetworkJson(json)).toThrow(
                'asymmetric road profile that cannot be imported yet',
            );
            expect(() =>
                parseRoadNetworkJson(json, { allowAsymmetricProfiles: false }),
            ).toThrow('cannot be imported yet');
        },
    );

    it.each([
        [
            'straight road',
            createStraightAsymmetricNetwork('asymmetric-1-forward-2-backward'),
        ],
        [
            'reversed straight road',
            createStraightAsymmetricNetwork(
                'asymmetric-2-forward-3-backward',
                true,
            ),
        ],
        [
            'curved road',
            createCurvedAsymmetricNetwork('asymmetric-3-forward-2-backward'),
        ],
        ['T-junction', createAsymmetricTJunctionNetwork()],
        ['mixed four-way intersection', createMixedFourWayNetwork()],
        ['angled four-way intersection', createAngledFourWayNetwork()],
    ] as const)(
        'restores a %s exactly through export and import',
        (_name, network) => {
            expect(roundTrip(network)).toEqual(network);
        },
    );

    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'preserves the orientation of %s in both directions of travel',
        (profile) => {
            const forward: RoadNetwork = roundTrip(
                createStraightAsymmetricNetwork(profile, false),
            );
            const reversed: RoadNetwork = roundTrip(
                createStraightAsymmetricNetwork(profile, true),
            );

            expect(forward.segments[0].profile).toBe(profile);
            expect(reversed.segments[0].profile).toBe(profile);
            expect(forward.segments[0].startNodeId).toBe('node-1');
            expect(
                forward.nodes.find((node) => node.id === 'node-1')?.point.x,
            ).toBe(-10);
            expect(
                reversed.nodes.find((node) => node.id === 'node-1')?.point.x,
            ).toBe(10);
        },
    );

    it.each([
        ['T-junction', createAsymmetricTJunctionNetwork()],
        ['mixed four-way intersection', createMixedFourWayNetwork()],
        ['angled four-way intersection', createAngledFourWayNetwork()],
    ] as const)(
        'keeps the lane and connection identifiers of a %s after reload',
        (_name, network) => {
            const before: LaneGraph = buildLaneGraph(network);
            const after: LaneGraph = buildLaneGraph(roundTrip(network));

            expect(after.lanes.map((lane) => lane.id)).toEqual(
                before.lanes.map((lane) => lane.id),
            );
            expect(
                after.connections.map((connection) => connection.id),
            ).toEqual(before.connections.map((connection) => connection.id));
            expect(
                after.trajectories.map((trajectory) => trajectory.connectionId),
            ).toEqual(
                before.trajectories.map(
                    (trajectory) => trajectory.connectionId,
                ),
            );
            expect(after.trajectoryIssues).toEqual([]);
        },
    );

    it('rejects an unknown road profile', () => {
        const network = {
            nodes: [
                { id: 'a', point: { x: 0, z: 0 } },
                { id: 'b', point: { x: 10, z: 0 } },
            ],
            segments: [
                {
                    id: 'road',
                    startNodeId: 'a',
                    endNodeId: 'b',
                    profile: 'asymmetric-4-forward-1-backward',
                },
            ],
        };

        expect(() =>
            parseRoadNetworkJson(JSON.stringify(network), ALLOW_ASYMMETRIC),
        ).toThrow('unknown road profile');
    });

    it('does not convert an asymmetric profile to a balanced profile', () => {
        const restored: RoadNetwork = roundTrip(
            createStraightAsymmetricNetwork('asymmetric-2-forward-1-backward'),
        );

        expect(restored.segments[0].profile).toBe(
            'asymmetric-2-forward-1-backward',
        );
    });

    it('rejects an imported network that joins unequal profiles', () => {
        const network: RoadNetwork = connectRoad(
            createStraightAsymmetricNetwork('asymmetric-2-forward-3-backward'),
            { x: 10, z: 0 },
            { x: 20, z: 0 },
            'two-lane',
        );

        expect(() =>
            parseRoadNetworkJson(JSON.stringify(network), ALLOW_ASYMMETRIC),
        ).toThrow('not supported');
    });

    it('imports an existing saved network without asymmetric profiles unchanged', () => {
        const network: RoadNetwork = connectRoad(
            connectRoad(
                createRoadNetwork(),
                { x: -10, z: 0 },
                { x: 0, z: 0 },
                'four-lane',
            ),
            { x: 0, z: 0 },
            { x: 0, z: 10 },
            'one-way-two-lane',
        );
        const json: string = JSON.stringify(network);

        expect(parseRoadNetworkJson(json)).toEqual(network);
        expect(parseRoadNetworkJson(json, ALLOW_ASYMMETRIC)).toEqual(network);
    });

    it('accepts lane movement configurations for the lanes of an asymmetric road', () => {
        // The north road has three backward lanes that enter the junction.
        expect(
            parseRoadNetworkJson(
                createTJunctionWithLaneMovements(2, 'segment-3', 'backward'),
                ALLOW_ASYMMETRIC,
            ).markingConfiguration?.laneMovements,
        ).toHaveLength(1);
        expect(
            parseRoadNetworkJson(
                createTJunctionWithLaneMovements(0, 'segment-1', 'forward'),
                ALLOW_ASYMMETRIC,
            ).markingConfiguration?.laneMovements,
        ).toHaveLength(1);
    });

    it('rejects lane movement configurations for a lane an asymmetric road does not have', () => {
        expect(() =>
            parseRoadNetworkJson(
                createTJunctionWithLaneMovements(3, 'segment-3', 'backward'),
                ALLOW_ASYMMETRIC,
            ),
        ).toThrow('does not own an incoming lane');
        expect(() =>
            parseRoadNetworkJson(
                createTJunctionWithLaneMovements(1, 'segment-1', 'forward'),
                ALLOW_ASYMMETRIC,
            ),
        ).toThrow('does not own an incoming lane');
    });
});
