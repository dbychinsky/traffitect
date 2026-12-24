import type { RoadNetwork } from '#/roads/network';

/**
 * Four-lane main road that narrows to a two-lane section between junctions.
 */
export const NARROWING_JUNCTION_NETWORK: RoadNetwork = {
    nodes: [
        {
            id: 'west',
            point: {
                x: -18,
                z: 0,
            },
        },
        {
            id: 'residential-junction',
            point: {
                x: -9,
                z: 0,
            },
        },
        {
            id: 'central-junction',
            point: {
                x: 0,
                z: 0,
            },
        },
        {
            id: 'employment-junction',
            point: {
                x: 9,
                z: 1,
            },
        },
        {
            id: 'east',
            point: {
                x: 18,
                z: 2,
            },
        },
        {
            id: 'residential-north',
            point: {
                x: -10,
                z: -9,
            },
        },
        {
            id: 'residential-south',
            point: {
                x: -8,
                z: 8,
            },
        },
        {
            id: 'central-south',
            point: {
                x: 1,
                z: 9,
            },
        },
        {
            id: 'employment-north',
            point: {
                x: 10,
                z: -9,
            },
        },
        {
            id: 'employment-south',
            point: {
                x: 8,
                z: 9,
            },
        },
    ],
    segments: [
        {
            id: 'western-connection',
            startNodeId: 'west',
            endNodeId: 'residential-junction',
            profile: 'four-lane',
        },
        {
            id: 'western-main',
            startNodeId: 'residential-junction',
            endNodeId: 'central-junction',
            profile: 'four-lane',
        },
        {
            id: 'bottleneck',
            startNodeId: 'central-junction',
            endNodeId: 'employment-junction',
            profile: 'two-lane',
        },
        {
            id: 'eastern-connection',
            startNodeId: 'employment-junction',
            endNodeId: 'east',
            profile: 'four-lane',
        },
        {
            id: 'residential-north-road',
            startNodeId: 'residential-north',
            endNodeId: 'residential-junction',
            profile: 'two-lane',
        },
        {
            id: 'residential-south-road',
            startNodeId: 'residential-junction',
            endNodeId: 'residential-south',
            profile: 'two-lane',
        },
        {
            id: 'central-south-road',
            startNodeId: 'central-junction',
            endNodeId: 'central-south',
            profile: 'two-lane',
        },
        {
            id: 'employment-north-road',
            startNodeId: 'employment-north',
            endNodeId: 'employment-junction',
            profile: 'two-lane',
        },
        {
            id: 'employment-south-road',
            startNodeId: 'employment-junction',
            endNodeId: 'employment-south',
            profile: 'two-lane',
        },
    ],
};
