import type { RoadNetwork } from '#/roads/network';

/**
 * Three junctions form a triangle whose connecting lanes are short, some of them
 * shorter than a sedan with spare room. Dense automatic traffic fills the ring with vehicles that wait for
 * each other.
 */
export const CLOSE_JUNCTION_LOOP_NETWORK: RoadNetwork = {
    nodes: [
        {
            id: 'node-1',
            point: { x: -9.50878393908421, z: 10.309476892788703 },
        },
        {
            id: 'node-2',
            point: { x: 5.727746103000461, z: -0.776550493107866 },
        },
        {
            id: 'node-3',
            point: { x: -3.2996923155205504, z: 5.791771116588903 },
        },
        {
            id: 'node-4',
            point: { x: 0.9330239428966358, z: 11.079767249858802 },
        },
        {
            id: 'node-5',
            point: { x: -9.234151577118531, z: -1.6222381655057276 },
        },
        {
            id: 'node-6',
            point: { x: 1.4222691031952537, z: 2.3560942624468444 },
        },
        {
            id: 'node-7',
            point: { x: -6.225220905155515, z: 2.136864213959603 },
        },
    ],
    segments: [
        {
            id: 'segment-1',
            startNodeId: 'node-1',
            endNodeId: 'node-3',
            profile: 'four-lane',
        },
        {
            id: 'segment-2',
            startNodeId: 'node-3',
            endNodeId: 'node-6',
            profile: 'four-lane',
        },
        {
            id: 'segment-5',
            startNodeId: 'node-6',
            endNodeId: 'node-2',
            profile: 'four-lane',
        },
        {
            id: 'segment-3',
            startNodeId: 'node-4',
            endNodeId: 'node-3',
            profile: 'four-lane',
        },
        {
            id: 'segment-4',
            startNodeId: 'node-3',
            endNodeId: 'node-7',
            profile: 'four-lane',
        },
        {
            id: 'segment-6',
            startNodeId: 'node-7',
            endNodeId: 'node-5',
            profile: 'four-lane',
        },
        {
            id: 'segment-7',
            startNodeId: 'node-6',
            endNodeId: 'node-7',
            profile: 'one-way-one-lane',
        },
    ],
    trafficSigns: [],
};

/**
 * Same layout idea with a one-way road whose mouths meet both junctions at a
 * strongly slanted angle. Lines on that road must end at its crosswalks.
 */
export const ONE_WAY_BYPASS_NETWORK: RoadNetwork = {
    nodes: [
        {
            id: 'node-1',
            point: { x: 2.4383332275814382, z: -0.7103230628843491 },
        },
        {
            id: 'node-2',
            point: { x: -10.026708006252012, z: 10.530396429409723 },
        },
        {
            id: 'node-3',
            point: { x: -6.640927797780489, z: 7.477169017478817 },
        },
        {
            id: 'node-4',
            point: { x: -13.047033206322272, z: 1.7043427901274946 },
        },
        {
            id: 'node-5',
            point: { x: -0.9090268108175579, z: 12.642439683490636 },
        },
        {
            id: 'node-6',
            point: { x: -2.798861794428648, z: 4.012472398799789 },
        },
        {
            id: 'node-7',
            point: { x: -10.264347277184267, z: 4.211944724493103 },
        },
    ],
    segments: [
        {
            id: 'segment-1',
            startNodeId: 'node-1',
            endNodeId: 'node-6',
            profile: 'four-lane',
        },
        {
            id: 'segment-5',
            startNodeId: 'node-6',
            endNodeId: 'node-3',
            profile: 'four-lane',
        },
        {
            id: 'segment-2',
            startNodeId: 'node-3',
            endNodeId: 'node-2',
            profile: 'four-lane',
        },
        {
            id: 'segment-3',
            startNodeId: 'node-4',
            endNodeId: 'node-7',
            profile: 'four-lane',
        },
        {
            id: 'segment-6',
            startNodeId: 'node-7',
            endNodeId: 'node-3',
            profile: 'four-lane',
        },
        {
            id: 'segment-4',
            startNodeId: 'node-3',
            endNodeId: 'node-5',
            profile: 'four-lane',
        },
        {
            id: 'segment-7',
            startNodeId: 'node-6',
            endNodeId: 'node-7',
            profile: 'one-way-one-lane',
        },
    ],
    trafficSigns: [],
};
