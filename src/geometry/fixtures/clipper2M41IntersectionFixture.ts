import type { RoadNetwork } from '#/geometry/roadGeometryTypes';

/** The exact M4.1 source network reported as rejected by the curve compiler. */
export const CLIPPER2_M41_REJECTED_NETWORK = {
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
            position: { x: -7.269389598940272, z: 6.052664775029516 },
        },
        'node-9': {
            id: 'node-9',
            position: { x: -2.9319929689445026, z: 9.61528182312863 },
        },
        'node-10': {
            id: 'node-10',
            position: { x: 0.8371047076262808, z: 11.828599209204352 },
        },
        'node-11': {
            id: 'node-11',
            position: { x: 2.9817361304287973, z: 5.293650772634063 },
        },
        'node-12': {
            id: 'node-12',
            position: { x: -3.0835546246016095, z: -0.1525457878219454 },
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
            profileId: 'region-01:legacy:local',
        },
        'segment-4': {
            id: 'segment-4',
            startNodeId: 'node-5',
            endNodeId: 'node-4',
            profileId: 'region-01:legacy:local',
        },
        'segment-5': {
            id: 'segment-5',
            startNodeId: 'node-4',
            endNodeId: 'node-6',
            profileId: 'region-01:legacy:local',
        },
        'segment-6': {
            id: 'segment-6',
            startNodeId: 'node-4',
            endNodeId: 'node-7',
            profileId: 'region-01:legacy:local',
        },
        'segment-7': {
            id: 'segment-7',
            startNodeId: 'node-8',
            endNodeId: 'node-9',
            profileId: 'local',
            geometry: {
                kind: 'cubic-bezier',
                startControl: {
                    x: -4.198833921597977,
                    z: 6.121243062399931,
                },
                endControl: {
                    x: -2.7530350449327203,
                    z: 7.308782078432969,
                },
            },
        },
        'segment-8': {
            id: 'segment-8',
            startNodeId: 'node-9',
            endNodeId: 'node-10',
            profileId: 'local',
            geometry: {
                kind: 'cubic-bezier',
                startControl: {
                    x: -2.9832018726931184,
                    z: 10.484751621514077,
                },
                endControl: {
                    x: -1.726835980502857,
                    z: 11.222524083539318,
                },
            },
        },
        'segment-9': {
            id: 'segment-9',
            startNodeId: 'node-11',
            endNodeId: 'node-12',
            profileId: 'local',
            geometry: {
                kind: 'cubic-bezier',
                startControl: {
                    x: 2.9910018660206386,
                    z: 1.4977939009946981,
                },
                endControl: {
                    x: 0.9692382810105031,
                    z: -0.31760495249063825,
                },
            },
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
} as const satisfies RoadNetwork;

/** Returns a fresh copy of the exact M4.1 source fixture. */
export function createClipper2M41RejectedNetwork(): RoadNetwork {
    return cloneNetwork(CLIPPER2_M41_REJECTED_NETWORK);
}

/** Returns the accepted eight-segment state from the M4.1 report. */
export function createClipper2M41AcceptedNetwork(): RoadNetwork {
    const network = createClipper2M41RejectedNetwork();
    const segments = { ...network.segments };
    const nodes = { ...network.nodes };
    delete segments['segment-9'];
    delete nodes['node-11'];
    delete nodes['node-12'];
    return { ...network, nodes, segments };
}

function cloneNetwork(network: RoadNetwork): RoadNetwork {
    return {
        ...network,
        nodes: { ...network.nodes },
        segments: { ...network.segments },
        profiles: { ...network.profiles },
    };
}
