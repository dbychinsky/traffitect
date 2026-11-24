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

/**
 * Four wide roads meet at a junction whose neighbours are closer than seven
 * units. Its compact contour overlaps the road mouths.
 */
export const CROWDED_FOUR_WAY_JUNCTION_NETWORK: RoadNetwork = {
    nodes: [
        {
            id: 'node-1',
            point: {
                x: -12.570264149597659,
                z: 12.008189378860726,
            },
        },
        {
            id: 'node-2',
            point: {
                x: 14.945560503584296,
                z: -7.460366046828359,
            },
        },
        {
            id: 'node-3',
            point: {
                x: -0.06629605890706358,
                z: 3.161127774021396,
            },
        },
        {
            id: 'node-4',
            point: {
                x: 3.7477375785885734,
                z: 9.334021611067497,
            },
        },
        {
            id: 'node-5',
            point: {
                x: -9.15984095046613,
                z: -11.556489466204432,
            },
        },
        {
            id: 'node-6',
            point: {
                x: 4.3013161065919325,
                z: 0.07086605758404883,
            },
        },
        {
            id: 'node-7',
            point: {
                x: 1.887019345892769,
                z: -4.398574781055146,
            },
        },
        {
            id: 'node-8',
            point: {
                x: -4.178210639564842,
                z: 6.070473139034021,
            },
        },
        {
            id: 'node-9',
            point: {
                x: -3.353611974318636,
                z: -2.1592899473052336,
            },
        },
        {
            id: 'node-10',
            point: {
                x: 2.7239474157646684,
                z: 7.67704933783035,
            },
        },
        {
            id: 'node-11',
            point: {
                x: -4.525033970139781,
                z: 6.315864629906145,
            },
        },
        {
            id: 'node-12',
            point: {
                x: 9.207988560774687,
                z: -3.400802548899536,
            },
        },
    ],
    segments: [
        {
            id: 'segment-1',
            startNodeId: 'node-1',
            endNodeId: 'node-8',
            profile: 'four-lane',
        },
        {
            id: 'segment-7',
            startNodeId: 'node-8',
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
            endNodeId: 'node-12',
            profile: 'four-lane',
        },
        {
            id: 'segment-12',
            startNodeId: 'node-12',
            endNodeId: 'node-2',
            profile: 'four-lane',
        },
        {
            id: 'segment-3',
            startNodeId: 'node-4',
            endNodeId: 'node-10',
            profile: 'four-lane',
        },
        {
            id: 'segment-10',
            startNodeId: 'node-10',
            endNodeId: 'node-3',
            profile: 'four-lane',
        },
        {
            id: 'segment-4',
            startNodeId: 'node-3',
            endNodeId: 'node-9',
            profile: 'four-lane',
        },
        {
            id: 'segment-8',
            startNodeId: 'node-9',
            endNodeId: 'node-5',
            profile: 'four-lane',
        },
        {
            id: 'segment-6',
            startNodeId: 'node-6',
            endNodeId: 'node-7',
            profile: 'one-way-one-lane',
        },
        {
            id: 'segment-9',
            startNodeId: 'node-9',
            endNodeId: 'node-8',
            profile: 'one-way-one-lane',
            controlPoint: {
                x: -8.067560208453543,
                z: 0.45940375987428084,
            },
        },
        {
            id: 'segment-11',
            startNodeId: 'node-11',
            endNodeId: 'node-10',
            profile: 'one-way-one-lane',
            controlPoint: {
                x: -1.679537080146563,
                z: 10.486779086840698,
            },
        },
        {
            id: 'segment-13',
            startNodeId: 'node-10',
            endNodeId: 'node-12',
            profile: 'one-way-one-lane',
            controlPoint: {
                x: 6.408061221128543,
                z: 5.311324382263582,
            },
        },
    ],
    trafficSigns: [],
};

/**
 * A two-lane road crosses two four-lane roads at about 37 degrees. Adjacent
 * approaches of each crossing share a narrow corner between their crosswalks.
 */
export const ACUTE_CROSSING_JUNCTIONS_NETWORK: RoadNetwork = {
    nodes: [
        {
            id: 'node-1',
            point: {
                x: -3.44629814400302,
                z: 5.053032476331207,
            },
        },
        {
            id: 'node-2',
            point: {
                x: 18.144174295655223,
                z: -11.52590229351079,
            },
        },
        {
            id: 'node-3',
            point: {
                x: 6.198114275260257,
                z: -2.3527380476486215,
            },
        },
        {
            id: 'node-4',
            point: {
                x: 11.893948184721218,
                z: 5.581544155819671,
            },
        },
        {
            id: 'node-5',
            point: {
                x: -1.6831131312242213,
                z: -13.331267855002892,
            },
        },
        {
            id: 'node-6',
            point: {
                x: 10.063786263329007,
                z: -5.321117915709151,
            },
        },
        {
            id: 'node-7',
            point: {
                x: 2.8341190726261796,
                z: -7.03877484104561,
            },
        },
        {
            id: 'node-8',
            point: {
                x: 2.7407859996710275,
                z: 0.30208204112528386,
            },
        },
        {
            id: 'node-9',
            point: {
                x: 9.127786911073073,
                z: 1.7282885106762693,
            },
        },
        {
            id: 'node-10',
            point: {
                x: 14.037935431341936,
                z: -8.372795455709804,
            },
        },
        {
            id: 'node-11',
            point: {
                x: 10.63509088878769,
                z: 3.827959132344705,
            },
        },
        {
            id: 'node-12',
            point: {
                x: 9.604170115865863,
                z: 7.524281780309506,
            },
        },
        {
            id: 'node-13',
            point: {
                x: 16.233825027078954,
                z: -16.246064341493017,
            },
        },
    ],
    segments: [
        {
            id: 'segment-1',
            startNodeId: 'node-1',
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
            id: 'segment-2',
            startNodeId: 'node-3',
            endNodeId: 'node-6',
            profile: 'four-lane',
        },
        {
            id: 'segment-5',
            startNodeId: 'node-6',
            endNodeId: 'node-10',
            profile: 'four-lane',
        },
        {
            id: 'segment-12',
            startNodeId: 'node-10',
            endNodeId: 'node-2',
            profile: 'four-lane',
        },
        {
            id: 'segment-3',
            startNodeId: 'node-4',
            endNodeId: 'node-11',
            profile: 'four-lane',
        },
        {
            id: 'segment-13',
            startNodeId: 'node-11',
            endNodeId: 'node-9',
            profile: 'four-lane',
        },
        {
            id: 'segment-10',
            startNodeId: 'node-9',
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
            controlPoint: {
                x: 6.6765457465805085,
                z: -10.236513953588023,
            },
        },
        {
            id: 'segment-9',
            startNodeId: 'node-7',
            endNodeId: 'node-8',
            profile: 'one-way-one-lane',
            controlPoint: {
                x: -1.2120697873639141,
                z: -4.185127502363048,
            },
        },
        {
            id: 'segment-11',
            startNodeId: 'node-8',
            endNodeId: 'node-9',
            profile: 'one-way-one-lane',
            controlPoint: {
                x: 5.5078247011012165,
                z: 3.93715306828975,
            },
        },
        {
            id: 'segment-14',
            startNodeId: 'node-12',
            endNodeId: 'node-11',
            profile: 'two-lane',
        },
        {
            id: 'segment-15',
            startNodeId: 'node-11',
            endNodeId: 'node-10',
            profile: 'two-lane',
        },
        {
            id: 'segment-16',
            startNodeId: 'node-10',
            endNodeId: 'node-13',
            profile: 'two-lane',
        },
    ],
    trafficSigns: [],
};

/**
 * A two-lane road crosses two four-lane roads at acute angles. One crossing
 * needs a raised trim cap; the other has a short four-lane stub to a dead end.
 */
export const ACUTE_CROSSINGS_WITH_SHORT_STUB_NETWORK: RoadNetwork = {
    nodes: [
        {
            id: 'node-1',
            point: {
                x: -20.801605169317742,
                z: 10.121636897655605,
            },
        },
        {
            id: 'node-2',
            point: {
                x: 10.682905779465248,
                z: -11.226497121847572,
            },
        },
        {
            id: 'node-3',
            point: {
                x: -8.510596453710715,
                z: 1.7876944799855323,
            },
        },
        {
            id: 'node-4',
            point: {
                x: -1.23808009587869,
                z: 11.07548568422124,
            },
        },
        {
            id: 'node-5',
            point: {
                x: -15.504222067115894,
                z: -7.143923032012157,
            },
        },
        {
            id: 'node-6',
            point: {
                x: -12.422369513470185,
                z: 4.440079828116695,
            },
        },
        {
            id: 'node-7',
            point: {
                x: -12.51688730783599,
                z: -3.3287729331791556,
            },
        },
        {
            id: 'node-8',
            point: {
                x: -5.123379978849492,
                z: 6.113536847899667,
            },
        },
        {
            id: 'node-9',
            point: {
                x: -3.1225666967262162,
                z: -1.865669599268886,
            },
        },
        {
            id: 'node-10',
            point: {
                x: -12.770787908372737,
                z: -3.653031504543628,
            },
        },
        {
            id: 'node-11',
            point: {
                x: 1.6782165181629338,
                z: -5.120850015974597,
            },
        },
        {
            id: 'node-12',
            point: {
                x: -2.820715022227664,
                z: 9.054289440003767,
            },
        },
        {
            id: 'node-13',
            point: {
                x: -3.9652875239344194,
                z: 12.660584553301419,
            },
        },
        {
            id: 'node-14',
            point: {
                x: 4.157977027192663,
                z: -12.93402759321608,
            },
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
            endNodeId: 'node-9',
            profile: 'four-lane',
        },
        {
            id: 'segment-10',
            startNodeId: 'node-9',
            endNodeId: 'node-11',
            profile: 'four-lane',
        },
        {
            id: 'segment-13',
            startNodeId: 'node-11',
            endNodeId: 'node-2',
            profile: 'four-lane',
        },
        {
            id: 'segment-3',
            startNodeId: 'node-4',
            endNodeId: 'node-12',
            profile: 'four-lane',
        },
        {
            id: 'segment-14',
            startNodeId: 'node-12',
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
            controlPoint: {
                x: -16.755339755428007,
                z: -0.9465083018503044,
            },
        },
        {
            id: 'segment-9',
            startNodeId: 'node-6',
            endNodeId: 'node-8',
            profile: 'one-way-one-lane',
            controlPoint: {
                x: -10.034765376368881,
                z: 7.930052155878791,
            },
        },
        {
            id: 'segment-11',
            startNodeId: 'node-8',
            endNodeId: 'node-9',
            profile: 'one-way-one-lane',
            controlPoint: {
                x: -1.5647852469065544,
                z: 3.225100865395998,
            },
        },
        {
            id: 'segment-12',
            startNodeId: 'node-9',
            endNodeId: 'node-7',
            profile: 'one-way-one-lane',
            controlPoint: {
                x: -6.9717974100083495,
                z: -6.172431970997007,
            },
        },
        {
            id: 'segment-15',
            startNodeId: 'node-13',
            endNodeId: 'node-12',
            profile: 'two-lane',
        },
        {
            id: 'segment-16',
            startNodeId: 'node-12',
            endNodeId: 'node-11',
            profile: 'two-lane',
        },
        {
            id: 'segment-17',
            startNodeId: 'node-11',
            endNodeId: 'node-14',
            profile: 'two-lane',
        },
    ],
    trafficSigns: [],
};
