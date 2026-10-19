import type { RoadNetwork } from '#/geometry/roadGeometryTypes';

/** Exact user-supplied 11-node/8-segment crossing candidate. */
export const CROSSING_TRIANGULATION_REGRESSION_CANDIDATE: RoadNetwork = {
    nodes: {
        'node-1': { id: 'node-1', position: { x: -11, z: -6 } },
        'node-2': { id: 'node-2', position: { x: 0, z: -6 } },
        'node-3': { id: 'node-3', position: { x: 11, z: -6 } },
        'node-4': { id: 'node-4', position: { x: 0, z: 3 } },
        'node-5': { id: 'node-5', position: { x: -9, z: 3 } },
        'node-6': { id: 'node-6', position: { x: 9, z: 3 } },
        'node-7': { id: 'node-7', position: { x: 0, z: 12 } },
        'node-8': {
            id: 'node-8',
            position: { x: -5.523736724165067, z: 8.127356937702908 },
        },
        'node-9': {
            id: 'node-9',
            position: { x: -6.057919627450717, z: -10.755842591535044 },
        },
        'node-10': {
            id: 'node-10',
            position: { x: -9.104433062035758, z: -9.292332804506604 },
        },
        'node-11': {
            id: 'node-11',
            position: { x: 9.603529261909893, z: -5.236627929605431 },
        },
    },
    segments: {
        'segment-1': {
            id: 'segment-1',
            startNodeId: 'node-1',
            endNodeId: 'node-2',
            profileId: 'region-01:legacy:highway',
        },
        'segment-2': {
            id: 'segment-2',
            startNodeId: 'node-2',
            endNodeId: 'node-3',
            profileId: 'region-01:legacy:highway',
        },
        'segment-3': {
            id: 'segment-3',
            startNodeId: 'node-2',
            endNodeId: 'node-4',
            profileId: 'local',
        },
        'segment-4': {
            id: 'segment-4',
            startNodeId: 'node-5',
            endNodeId: 'node-4',
            profileId: 'local',
        },
        'segment-5': {
            id: 'segment-5',
            startNodeId: 'node-4',
            endNodeId: 'node-6',
            profileId: 'local',
        },
        'segment-6': {
            id: 'segment-6',
            startNodeId: 'node-4',
            endNodeId: 'node-7',
            profileId: 'local',
        },
        'segment-7': {
            id: 'segment-7',
            startNodeId: 'node-8',
            endNodeId: 'node-9',
            profileId: 'local',
        },
        'segment-8': {
            id: 'segment-8',
            startNodeId: 'node-10',
            endNodeId: 'node-11',
            profileId: 'local',
        },
    },
    profiles: {
        local: { id: 'local', width: 2 },
        wide: { id: 'wide', width: 4 },
        'region-01:legacy:local': {
            id: 'region-01:legacy:local',
            width: 1.2,
        },
        'region-01:legacy:wide': {
            id: 'region-01:legacy:wide',
            width: 2.4,
        },
        'region-01:legacy:highway': {
            id: 'region-01:legacy:highway',
            width: 1.2,
        },
    },
    identity: { networkId: 'region-01' },
};
