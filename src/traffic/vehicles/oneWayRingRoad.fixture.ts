import type { RoadNetwork } from '#/roads/network';

/**
 * Two diagonal roads cross, and four one-way roads form a ring around the
 * crossing. The lanes hold three to six cars, and several rings share a lane, so
 * dense traffic easily fills one of them completely.
 */
export const ONE_WAY_RING_ROAD_NETWORK: RoadNetwork = {
    nodes: [
        { id: 'node-1', point: { x: -8.438, z: 11.546 } },
        { id: 'node-2', point: { x: 12.669, z: -9.275 } },
        { id: 'node-3', point: { x: 1.008, z: 2.228 } },
        { id: 'node-4', point: { x: -6.887, z: -5.777 } },
        { id: 'node-5', point: { x: 9.429, z: 10.765 } },
        { id: 'node-6', point: { x: 7.02, z: -3.703 } },
        { id: 'node-7', point: { x: 5.721, z: 7.006 } },
        { id: 'node-8', point: { x: -3.914, z: -2.762 } },
        { id: 'node-10', point: { x: -3.908, z: 7.077 } },
    ],
    segments: [
        {
            id: 'segment-1',
            startNodeId: 'node-1',
            endNodeId: 'node-10',
            profile: 'two-lane',
        },
        {
            id: 'segment-10',
            startNodeId: 'node-10',
            endNodeId: 'node-3',
            profile: 'two-lane',
        },
        {
            id: 'segment-2',
            startNodeId: 'node-3',
            endNodeId: 'node-6',
            profile: 'two-lane',
        },
        {
            id: 'segment-5',
            startNodeId: 'node-6',
            endNodeId: 'node-2',
            profile: 'two-lane',
        },
        {
            id: 'segment-3',
            startNodeId: 'node-4',
            endNodeId: 'node-8',
            profile: 'four-lane',
        },
        {
            id: 'segment-8',
            startNodeId: 'node-8',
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
            startNodeId: 'node-7',
            endNodeId: 'node-6',
            profile: 'one-way-one-lane',
        },
        {
            id: 'segment-9',
            startNodeId: 'node-6',
            endNodeId: 'node-8',
            profile: 'one-way-one-lane',
        },
        {
            id: 'segment-11',
            startNodeId: 'node-8',
            endNodeId: 'node-10',
            profile: 'one-way-one-lane',
        },
        {
            id: 'segment-12',
            startNodeId: 'node-10',
            endNodeId: 'node-7',
            profile: 'one-way-one-lane',
        },
    ],
};
