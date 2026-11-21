import type { RoadNetwork } from '#/roads/network';

/**
 * Captures deterministic networks equivalent to editor-created junctions.
 */
export const PERPENDICULAR_T_JUNCTION_NETWORK: RoadNetwork = {
    nodes: [
        { id: 'west', point: { x: -12, z: 0 } },
        { id: 'junction', point: { x: 0, z: 0 } },
        { id: 'east', point: { x: 12, z: 0 } },
        { id: 'north', point: { x: 0, z: 12 } },
    ],
    segments: [
        {
            id: 'main-west',
            startNodeId: 'west',
            endNodeId: 'junction',
            profile: 'four-lane',
        },
        {
            id: 'main-east',
            startNodeId: 'junction',
            endNodeId: 'east',
            profile: 'four-lane',
        },
        {
            id: 'side-north',
            startNodeId: 'junction',
            endNodeId: 'north',
            profile: 'two-lane',
        },
    ],
};

/**
 * Captures a 45-degree side-road approach.
 */
export const ACUTE_T_JUNCTION_NETWORK: RoadNetwork = {
    ...PERPENDICULAR_T_JUNCTION_NETWORK,
    nodes: [
        ...PERPENDICULAR_T_JUNCTION_NETWORK.nodes.slice(0, 3),
        { id: 'north-east', point: { x: 8.485281, z: 8.485281 } },
    ],
    segments: [
        ...PERPENDICULAR_T_JUNCTION_NETWORK.segments.slice(0, 2),
        {
            id: 'side-north-east',
            startNodeId: 'junction',
            endNodeId: 'north-east',
            profile: 'two-lane',
        },
    ],
};

/**
 * Captures a shallow 30-degree Y junction.
 */
export const SHALLOW_Y_JUNCTION_NETWORK: RoadNetwork = {
    nodes: [
        { id: 'west', point: { x: -12, z: 0 } },
        { id: 'junction', point: { x: 0, z: 0 } },
        { id: 'east', point: { x: 12, z: 0 } },
        { id: 'north-east', point: { x: 10.392305, z: 6 } },
    ],
    segments: [
        {
            id: 'west-arm',
            startNodeId: 'west',
            endNodeId: 'junction',
            profile: 'two-lane',
        },
        {
            id: 'east-arm',
            startNodeId: 'junction',
            endNodeId: 'east',
            profile: 'two-lane',
        },
        {
            id: 'north-east-arm',
            startNodeId: 'junction',
            endNodeId: 'north-east',
            profile: 'two-lane',
        },
    ],
};

/**
 * Captures a four-lane road joined by a narrow one-way side road.
 */
export const MIXED_WIDTH_T_JUNCTION_NETWORK: RoadNetwork = {
    ...PERPENDICULAR_T_JUNCTION_NETWORK,
    segments: [
        ...PERPENDICULAR_T_JUNCTION_NETWORK.segments.slice(0, 2),
        {
            id: 'one-way-side',
            startNodeId: 'junction',
            endNodeId: 'north',
            profile: 'one-way-one-lane',
        },
    ],
};

/**
 * Captures two close-angle side roads at a four-arm junction.
 *
 * The close approaches make the shared boundary cross interior lane markings
 * before the retained section endpoint.
 */
export const CLOSE_ANGLE_DOUBLE_SIDE_JUNCTION_NETWORK: RoadNetwork = {
    nodes: [
        { id: 'junction', point: { x: 0, z: 0 } },
        { id: 'east', point: { x: 12, z: 0 } },
        { id: 'west', point: { x: -12, z: 0 } },
        {
            id: 'north-east',
            point: {
                x: 12 * Math.cos((5 * Math.PI) / 180),
                z: 12 * Math.sin((5 * Math.PI) / 180),
            },
        },
        {
            id: 'south-west',
            point: {
                x: 12 * Math.cos((185 * Math.PI) / 180),
                z: 12 * Math.sin((185 * Math.PI) / 180),
            },
        },
    ],
    segments: [
        {
            id: 'east-arm',
            startNodeId: 'junction',
            endNodeId: 'east',
            profile: 'four-lane',
        },
        {
            id: 'west-arm',
            startNodeId: 'junction',
            endNodeId: 'west',
            profile: 'two-lane',
        },
        {
            id: 'north-east-arm',
            startNodeId: 'junction',
            endNodeId: 'north-east',
            profile: 'two-lane',
        },
        {
            id: 'south-west-arm',
            startNodeId: 'junction',
            endNodeId: 'south-west',
            profile: 'two-lane',
        },
    ],
};

/**
 * Captures the close-angle junction with a curved side-road approach.
 */
export const CLOSE_ANGLE_CURVED_SIDE_JUNCTION_NETWORK: RoadNetwork = {
    ...CLOSE_ANGLE_DOUBLE_SIDE_JUNCTION_NETWORK,
    segments: CLOSE_ANGLE_DOUBLE_SIDE_JUNCTION_NETWORK.segments.map(
        (segment) =>
            segment.id === 'north-east-arm'
                ? { ...segment, controlPoint: { x: 8, z: 5 } }
                : segment,
    ),
};
