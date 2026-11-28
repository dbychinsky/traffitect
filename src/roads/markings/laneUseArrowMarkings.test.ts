import { describe, expect, it } from 'vitest';
import type { RoadNetwork, RoadNode, RoadSegment } from '#/roads/network';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import type { LaneMovementConfiguration } from '#/traffic/lanes/laneMovementConfiguration';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { resolveLaneUseArrowMarkings } from '#/roads/markings/laneUseArrowMarkings';
import { setLaneMovementEditorMovements } from '#/state/laneMovementEditing';

describe('lane-use arrow markings', () => {
    it('renders a supported visible effective movement combination', () => {
        const network: RoadNetwork = createCustomMovementNetwork(['left']);
        const graph: LaneGraph = buildLaneGraph(network);
        const configurations: readonly LaneMovementConfiguration[] =
            network.markingConfiguration?.laneMovements ?? [];

        expect(
            resolveLaneUseArrowMarkings(
                graph,
                configurations,
                DEFAULT_ROAD_MARKING_STANDARD,
                [],
                [],
            ),
        ).toMatchObject([
            {
                id: 'lane-use-arrow:center:west-road:forward:0',
                kind: 'pavement-symbol',
                symbol: { arrow: 'left', type: 'lane-use-arrow' },
            },
        ]);
    });

    it('renders the all-direction combination supported by the US profile', () => {
        const network: RoadNetwork = createCustomMovementNetwork([
            'left',
            'straight',
            'right',
        ]);
        const graph: LaneGraph = buildLaneGraph(network);

        expect(
            resolveLaneUseArrowMarkings(
                graph,
                network.markingConfiguration?.laneMovements ?? [],
                DEFAULT_ROAD_MARKING_STANDARD,
                [],
                [],
            ),
        ).toMatchObject([
            {
                symbol: {
                    arrow: 'through-left-right',
                    type: 'lane-use-arrow',
                },
            },
        ]);
    });
});

function createCustomMovementNetwork(
    allowedMovements: readonly ('left' | 'straight' | 'right')[],
): RoadNetwork {
    const network: RoadNetwork = {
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
    const graph: LaneGraph = buildLaneGraph(network);
    const configuredNetwork: RoadNetwork | null =
        setLaneMovementEditorMovements(
            network,
            graph,
            {
                direction: 'forward',
                laneIndex: 0,
                nodeId: 'center',
                segmentId: 'west-road',
            },
            allowedMovements,
        );

    if (configuredNetwork === null) {
        throw new Error(
            'Expected the lane movement configuration to be valid.',
        );
    }

    return configuredNetwork;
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
