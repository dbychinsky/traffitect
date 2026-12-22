import { describe, expect, it } from 'vitest';
import { parseRoadNetworkJson } from '#/persistence/roadNetworkFile';

const nodes = [
    { id: 'start', point: { x: 0, z: 0 } },
    { id: 'end', point: { x: 10, z: 0 } },
];
const segment = {
    id: 'road',
    startNodeId: 'start',
    endNodeId: 'end',
    profile: 'two-lane',
};
const approach = { nodeId: 'end', segmentId: 'road' };

describe('development network import validation', () => {
    it('rejects approach controls whose road does not meet the node', () => {
        const network = {
            nodes: [...nodes, { id: 'other', point: { x: 20, z: 0 } }],
            segments: [segment],
            markingConfiguration: {
                approachControls: [
                    { nodeId: 'other', segmentId: 'road', control: 'stop' },
                ],
            },
        };
        expect(() => parseRoadNetworkJson(JSON.stringify(network))).toThrow(
            'must reference an existing approach',
        );
    });

    it.each([
        [
            'node',
            { nodes: [...nodes, nodes[0]], segments: [segment] },
            'Duplicate node id',
        ],
        [
            'segment',
            { nodes, segments: [segment, segment] },
            'Duplicate segment id',
        ],
        [
            'lane-use sign override',
            { laneUseControlSigns: [{ ...approach, mode: 'hidden' }] },
            'Duplicate lane-use sign',
        ],
        [
            'lane movement configuration',
            {
                laneMovements: [
                    {
                        ...approach,
                        direction: 'forward',
                        laneIndex: 0,
                        mode: 'automatic',
                        arrowVisibility: 'visible',
                    },
                ],
            },
            'Duplicate lane movement',
        ],
        [
            'traffic-control marking',
            { trafficControlMarkings: [{ ...approach, mode: 'disabled' }] },
            'Duplicate traffic-control marking',
        ],
        [
            'segment crosswalk',
            {
                segmentCrosswalks: [
                    {
                        id: 'crosswalk',
                        segmentId: 'road',
                        distanceAlongSegment: 4,
                    },
                ],
            },
            'Duplicate segment crosswalk',
        ],
        [
            'pavement word',
            {
                pavementWords: [
                    {
                        id: 'word',
                        segmentId: 'road',
                        direction: 'forward',
                        laneIndex: 0,
                        distanceAlongSegment: 4,
                        templateId: 'stop',
                    },
                ],
            },
            'valid lane placement',
        ],
    ])('rejects duplicate %s entries', (name, value, message) => {
        const network =
            name === 'node' || name === 'segment'
                ? value
                : {
                      nodes,
                      segments: [segment],
                      markingConfiguration: Object.fromEntries(
                          Object.entries(value).map(([key, entries]) => [
                              key,
                              [...entries, ...entries],
                          ]),
                      ),
                  };
        expect(() => parseRoadNetworkJson(JSON.stringify(network))).toThrow(
            message,
        );
    });
});
