import { describe, expect, it } from 'vitest';
import {
    insertRoadSegment,
    removeRoadSection,
    type RoadNetwork,
} from '#/roads/network';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    generateAutomaticSignalProgram,
    getEffectiveTrafficSignalControllers,
} from '#/traffic/signals/trafficSignalProgram';

describe('traffic signals after a road split', () => {
    it.each([
        ['ends at the junction', -40],
        ['starts at the junction', 40],
    ])(
        'keeps the program when a side road joins a road that %s',
        (_name, x) => {
            const network: RoadNetwork = createSignalizedCross();
            expect(countActiveSignals(network)).toBe(1);

            const built = insertRoadSegment(
                network,
                null,
                { x, z: 0 },
                null,
                { x, z: 20 },
                'two-lane',
            );
            if (!built.success) throw new Error(built.error);
            expect(countActiveSignals(built.network)).toBe(1);

            const removed = removeRoadSection(
                built.network,
                built.segments[0].id,
                { x, z: 20 },
                6,
            );
            if (!removed.success) throw new Error(removed.error);
            expect(countActiveSignals(removed.network)).toBe(1);
        },
    );

    it('keeps the program when the pieces join again', () => {
        const network: RoadNetwork = createSignalizedCross();
        const built = insertRoadSegment(
            network,
            null,
            { x: -40, z: 0 },
            null,
            { x: -40, z: 5 },
            'two-lane',
        );
        if (!built.success) throw new Error(built.error);
        const removed = removeRoadSection(built.network, built.segments[0].id, {
            x: -40,
            z: 3,
        });
        if (!removed.success) throw new Error(removed.error);

        expect(removed.network.segments).toHaveLength(network.segments.length);
        expect(removed.network.trafficSignalControllers).toEqual(
            network.trafficSignalControllers,
        );
    });
});

function countActiveSignals(network: RoadNetwork): number {
    return getEffectiveTrafficSignalControllers(
        buildLaneGraph(network),
        network.trafficSignalControllers,
    ).length;
}

function createSignalizedCross(): RoadNetwork {
    const network: RoadNetwork = {
        nodes: [
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'west', point: { x: -60, z: 0 } },
            { id: 'east', point: { x: 60, z: 0 } },
            { id: 'north', point: { x: 0, z: -60 } },
            { id: 'south', point: { x: 0, z: 60 } },
        ],
        segments: [
            createRoad('west-road', 'west', 'center'),
            createRoad('east-road', 'center', 'east'),
            createRoad('north-road', 'center', 'north'),
            createRoad('south-road', 'center', 'south'),
        ],
    };
    const program = generateAutomaticSignalProgram(
        buildLaneGraph(network),
        'center',
    );
    if (!program.success) throw new Error(program.error);

    return { ...network, trafficSignalControllers: [program.controller] };
}

function createRoad(
    id: string,
    startNodeId: string,
    endNodeId: string,
): RoadNetwork['segments'][number] {
    return { endNodeId, id, profile: 'two-lane', startNodeId };
}
