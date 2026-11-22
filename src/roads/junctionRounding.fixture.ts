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

/**
 * Captures a curved four-lane approach whose two centerline strokes meet
 * different sampled boundary points.
 */
export const CURVED_MAIN_DOUBLE_YELLOW_JUNCTION_NETWORK: RoadNetwork = {
    nodes: [
        { id: 'junction', point: { x: 0, z: 0 } },
        { id: 'east', point: { x: 12, z: 0 } },
        { id: 'west', point: { x: -12, z: 0 } },
        {
            id: 'north-east',
            point: {
                x: 12 * Math.cos((35 * Math.PI) / 180),
                z: 12 * Math.sin((35 * Math.PI) / 180),
            },
        },
        {
            id: 'south-west',
            point: {
                x: 12 * Math.cos((215 * Math.PI) / 180),
                z: 12 * Math.sin((215 * Math.PI) / 180),
            },
        },
    ],
    segments: [
        {
            id: 'curved-main',
            startNodeId: 'junction',
            endNodeId: 'east',
            profile: 'four-lane',
            controlPoint: { x: -8, z: -8 },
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
 * Captures a short two-lane section retained between two T junctions.
 */
export const SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK: RoadNetwork = {
    nodes: [
        { id: 'west-junction', point: { x: -1.25, z: 0 } },
        { id: 'east-junction', point: { x: 1.25, z: 0 } },
        { id: 'west-north', point: { x: -1.25, z: 6 } },
        { id: 'west-south', point: { x: -1.25, z: -6 } },
        { id: 'east-north', point: { x: 1.25, z: 6 } },
        { id: 'east-south', point: { x: 1.25, z: -6 } },
    ],
    segments: [
        {
            id: 'short-main',
            startNodeId: 'west-junction',
            endNodeId: 'east-junction',
            profile: 'two-lane',
        },
        {
            id: 'west-north-branch',
            startNodeId: 'west-junction',
            endNodeId: 'west-north',
            profile: 'two-lane',
        },
        {
            id: 'west-south-branch',
            startNodeId: 'west-junction',
            endNodeId: 'west-south',
            profile: 'two-lane',
        },
        {
            id: 'east-north-branch',
            startNodeId: 'east-junction',
            endNodeId: 'east-north',
            profile: 'two-lane',
        },
        {
            id: 'east-south-branch',
            startNodeId: 'east-junction',
            endNodeId: 'east-south',
            profile: 'two-lane',
        },
    ],
};

/**
 * Captures a four-arm angled junction with a concave boundary approach.
 */
export const ANGLED_CONCAVE_JUNCTION_NETWORK: RoadNetwork = {
    nodes: [
        { id: 'junction', point: { x: 0, z: 0 } },
        {
            id: 'arm-0',
            point: { x: 2.760844734235797, z: 9.079727325440686 },
        },
        {
            id: 'arm-1',
            point: { x: -10.450923472253745, z: -9.64032244078231 },
        },
        {
            id: 'arm-2',
            point: { x: -9.013443879693169, z: -9.19635000934788 },
        },
        {
            id: 'arm-3',
            point: { x: 4.260897553919221, z: -12.272914453747692 },
        },
    ],
    segments: [
        {
            id: 'arm-0',
            startNodeId: 'junction',
            endNodeId: 'arm-0',
            profile: 'four-lane',
        },
        {
            id: 'arm-1',
            startNodeId: 'junction',
            endNodeId: 'arm-1',
            profile: 'four-lane',
        },
        {
            id: 'arm-2',
            startNodeId: 'junction',
            endNodeId: 'arm-2',
            profile: 'two-lane',
        },
        {
            id: 'arm-3',
            startNodeId: 'junction',
            endNodeId: 'arm-3',
            profile: 'four-lane',
        },
    ],
};

/**
 * Captures a degree-two curved join whose edge marking reaches a nearby
 * multi-road junction boundary.
 */
export const CURVED_JOIN_NEARBY_JUNCTION_NETWORK: RoadNetwork = {
    nodes: [
        { id: 'previous', point: { x: -8, z: 0 } },
        { id: 'curve', point: { x: 0, z: 0 } },
        { id: 'junction', point: { x: 1, z: 1 } },
        { id: 'upper', point: { x: 1, z: 9 } },
        { id: 'right', point: { x: 9, z: 1 } },
    ],
    segments: [
        {
            id: 'before-curve',
            startNodeId: 'previous',
            endNodeId: 'curve',
            profile: 'two-lane',
            controlPoint: { x: -4, z: 5 },
        },
        {
            id: 'curve-to-junction',
            startNodeId: 'curve',
            endNodeId: 'junction',
            profile: 'two-lane',
            controlPoint: { x: 4, z: -4 },
        },
        {
            id: 'upper-arm',
            startNodeId: 'junction',
            endNodeId: 'upper',
            profile: 'two-lane',
        },
        {
            id: 'right-arm',
            startNodeId: 'junction',
            endNodeId: 'right',
            profile: 'two-lane',
        },
    ],
};

/**
 * Captures a narrow branch that starts at one junction and enters a nearby
 * second junction boundary before reaching its endpoint.
 */
export const NEARBY_JUNCTION_EDGE_CLIPPING_NETWORK: RoadNetwork = {
    nodes: [
        { id: 'main-start', point: { x: -16, z: -16 } },
        {
            id: 'junction-a',
            point: { x: -1.4217124868876547, z: -1.4217124868876547 },
        },
        {
            id: 'junction-b',
            point: { x: 1.4217124868876547, z: 1.4217124868876547 },
        },
        { id: 'main-end', point: { x: 16, z: 16 } },
        {
            id: 'branch-a-end',
            point: { x: 4.581963075731945, z: 6.57552952138021 },
        },
        {
            id: 'branch-b-end',
            point: { x: -0.8401991284933217, z: -8.31911683325776 },
        },
    ],
    segments: [
        {
            id: 'main-before',
            startNodeId: 'main-start',
            endNodeId: 'junction-a',
            profile: 'four-lane',
        },
        {
            id: 'main-between',
            startNodeId: 'junction-a',
            endNodeId: 'junction-b',
            profile: 'four-lane',
        },
        {
            id: 'main-after',
            startNodeId: 'junction-b',
            endNodeId: 'main-end',
            profile: 'four-lane',
        },
        {
            id: 'nearby-branch',
            startNodeId: 'junction-a',
            endNodeId: 'branch-a-end',
            profile: 'two-lane',
        },
        {
            id: 'other-branch',
            startNodeId: 'junction-b',
            endNodeId: 'branch-b-end',
            profile: 'two-lane',
        },
    ],
};
