import type {
    RoadNetwork,
    RoadNode,
    RoadSegment,
} from '#/geometry/roadGeometryTypes';

const localProfile = { id: 'local', width: 2 };

export interface Phase3Fixture {
    readonly id: string;
    readonly network: RoadNetwork;
}

export const phase3SupportedFixtures: readonly Phase3Fixture[] = [
    {
        id: 'short-positive-road',
        network: network(
            [segment('short-road', 'start', 'end')],
            [node('start', 0, 0), node('end', 0.001, 0)],
        ),
    },
    {
        id: 'orthogonal-crossing',
        network: network(
            [
                segment('horizontal', 'west', 'east'),
                segment('vertical', 'south', 'north'),
            ],
            [
                node('west', -10, 0),
                node('east', 10, 0),
                node('south', 0, -10),
                node('north', 0, 10),
            ],
        ),
    },
    {
        id: 'diagonal-crossing',
        network: network(
            [
                segment('diagonal-a', 'north-west', 'south-east'),
                segment('diagonal-b', 'south-west', 'north-east'),
            ],
            [
                node('north-west', -10, -10),
                node('south-east', 10, 10),
                node('south-west', -10, 10),
                node('north-east', 10, -10),
            ],
        ),
    },
    {
        id: 'acute-crossing',
        network: network(
            [
                segment('baseline', 'baseline-start', 'baseline-end'),
                segment('acute', 'acute-start', 'acute-end'),
            ],
            [
                node('baseline-start', -10, 0),
                node('baseline-end', 10, 0),
                node('acute-start', -10, -2),
                node('acute-end', 10, 2),
            ],
        ),
    },
    {
        id: 'close-junction-chain',
        network: network(
            [
                segment('chain-a', 'chain-0', 'chain-1'),
                segment('chain-b', 'chain-1', 'chain-2'),
                segment('chain-c', 'chain-2', 'chain-3'),
            ],
            [
                node('chain-0', 0, 0),
                node('chain-1', 4, 0),
                node('chain-2', 4, 4),
                node('chain-3', 8, 4),
            ],
        ),
    },
    {
        id: 'two-by-two-grid',
        network: network(
            [
                segment('row-0', 'row-0-start', 'row-0-end'),
                segment('row-1', 'row-1-start', 'row-1-end'),
                segment('column-0', 'column-0-start', 'column-0-end'),
                segment('column-1', 'column-1-start', 'column-1-end'),
            ],
            [
                node('row-0-start', -10, 0),
                node('row-0-end', 20, 0),
                node('row-1-start', -10, 10),
                node('row-1-end', 20, 10),
                node('column-0-start', 0, -10),
                node('column-0-end', 0, 20),
                node('column-1-start', 10, -10),
                node('column-1-end', 10, 20),
            ],
        ),
    },
    {
        id: 'closed-rectangular-loop',
        network: network(
            [
                segment('loop-west', 'loop-south-west', 'loop-north-west'),
                segment('loop-north', 'loop-north-west', 'loop-north-east'),
                segment('loop-east', 'loop-north-east', 'loop-south-east'),
                segment('loop-south', 'loop-south-east', 'loop-south-west'),
            ],
            [
                node('loop-south-west', 0, 0),
                node('loop-north-west', 0, 10),
                node('loop-north-east', 20, 10),
                node('loop-south-east', 20, 0),
            ],
        ),
    },
    {
        id: 'crossing-with-nearby-t-junction',
        network: network(
            [
                segment('crossing-horizontal', 'cross-west', 'cross-east'),
                segment('crossing-vertical', 'cross-south', 'cross-north'),
                segment('nearby-branch', 'branch-base', 'branch-top'),
            ],
            [
                node('cross-west', -10, 0),
                node('cross-east', 10, 0),
                node('cross-south', 0, -10),
                node('cross-north', 0, 10),
                node('branch-base', 2, 0),
                node('branch-top', 2, 8),
            ],
        ),
    },
    {
        id: 'disconnected-diverse-directions',
        network: network(
            [
                segment(
                    'horizontal-island',
                    'horizontal-start',
                    'horizontal-end',
                ),
                segment('diagonal-island', 'diagonal-start', 'diagonal-end'),
                segment('vertical-island', 'vertical-start', 'vertical-end'),
            ],
            [
                node('horizontal-start', 0, 0),
                node('horizontal-end', 10, 0),
                node('diagonal-start', 30, 0),
                node('diagonal-end', 36, 6),
                node('vertical-start', 50, -5),
                node('vertical-end', 50, 5),
            ],
        ),
    },
];

function network(
    segments: readonly RoadSegment[],
    nodes: readonly RoadNode[],
): RoadNetwork {
    return {
        nodes: Object.fromEntries(nodes.map((item) => [item.id, item])),
        segments: Object.fromEntries(segments.map((item) => [item.id, item])),
        profiles: { local: localProfile },
    };
}

function node(id: string, x: number, z: number): RoadNode {
    return { id, position: { x, z } };
}

function segment(
    id: string,
    startNodeId: string,
    endNodeId: string,
): RoadSegment {
    return { id, startNodeId, endNodeId, profileId: 'local' };
}
