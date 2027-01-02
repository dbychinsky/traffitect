import {
    createPavementWordMarkingId,
    setPavementWordMarking,
    setSegmentCrosswalkMarking,
} from '#/roads/markings/roadMarkingConfiguration';
import type { SupportedPavementWordTemplateId } from '#/roads/markings/pavementMarkingCatalog';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import {
    createRoadNetwork,
    insertCurvedRoadSegment,
    insertRoadSegment,
    type RoadNetwork,
    type RoadNode,
    type RoadSegment,
} from '#/roads/network';
import { setRoadSidewalkType, type SidewalkType } from '#/roads/sidewalkTypes';
import { setTrafficSign, type TrafficSignType } from '#/roads/trafficSigns';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { generateAutomaticSignalProgram } from '#/traffic/signals/trafficSignalProgram';
import { createTrafficSignPlacements } from '#/traffic/signs/trafficSignPlacement';

/** Half of the length of a sample road. */
const SAMPLE_HALF_LENGTH: number = 4;
const ARM_LENGTH: number = 7;
/** Leaves room for the complete change between two roads. */
const TRANSITION_ROAD_LENGTH: number = 16;
const TURNING_CIRCLE_RADIUS: number = 1.7;
const TURNING_CIRCLE_SEGMENTS: number = 5;

type Line = readonly [
    startX: number,
    startZ: number,
    endX: number,
    endZ: number,
];

/** Creates one straight road from left to right. */
export function createStraightRoad(
    profile: RoadProfile,
    halfLength: number = SAMPLE_HALF_LENGTH,
): RoadNetwork {
    return createRoads(profile, [[-halfLength, 0, halfLength, 0]]);
}

/** Creates the two carriageways of a highway. */
export function createDividedHighway(): RoadNetwork {
    return createRoads('highway', [
        [-SAMPLE_HALF_LENGTH, 1.3, SAMPLE_HALF_LENGTH, 1.3],
        [SAMPLE_HALF_LENGTH, -1.3, -SAMPLE_HALF_LENGTH, -1.3],
    ]);
}

export function createBend(): RoadNetwork {
    const result = insertCurvedRoadSegment(
        createRoadNetwork(),
        null,
        { x: -4, z: 3 },
        { x: 3, z: 3 },
        null,
        { x: 3, z: -4 },
        'two-lane',
    );

    return unwrap(result);
}

/** Joins two roads at the origin, so the lanes change between them. */
export function createProfileChange(
    first: RoadProfile,
    second: RoadProfile,
    isCurved: boolean = false,
): RoadNetwork {
    const center: RoadPoint = { x: 0, z: 0 };
    const start: RoadPoint = { x: -TRANSITION_ROAD_LENGTH, z: 0 };
    const network: RoadNetwork = unwrap(
        insertRoadSegment(
            createRoadNetwork(),
            null,
            start,
            null,
            center,
            first,
        ),
    );
    const { id } = getCenterNode(network);

    return unwrap(
        isCurved
            ? insertCurvedRoadSegment(
                  network,
                  id,
                  center,
                  { x: TRANSITION_ROAD_LENGTH / 2, z: 0 },
                  null,
                  {
                      x: TRANSITION_ROAD_LENGTH * 0.85,
                      z: -TRANSITION_ROAD_LENGTH / 2,
                  },
                  second,
              )
            : insertRoadSegment(
                  network,
                  id,
                  center,
                  null,
                  { x: TRANSITION_ROAD_LENGTH, z: 0 },
                  second,
              ),
    );
}

export function createTJunction(
    profile: RoadProfile = 'two-lane',
): RoadNetwork {
    return createRoads(profile, [
        [-ARM_LENGTH, 0, ARM_LENGTH, 0],
        [0, ARM_LENGTH, 0, 0],
    ]);
}

export function createCrossroads(
    profile: RoadProfile = 'two-lane',
): RoadNetwork {
    return createRoads(profile, [
        [-ARM_LENGTH, 0, ARM_LENGTH, 0],
        [0, ARM_LENGTH, 0, -ARM_LENGTH],
    ]);
}

/** Creates a crossing of wide roads with the automatic signal program. */
export function createSignalizedJunction(): RoadNetwork {
    const network: RoadNetwork = createCrossroads('four-lane');
    const { id } = getCenterNode(network);
    const program = generateAutomaticSignalProgram(buildLaneGraph(network), id);
    if (!program.success) throw new Error(program.error);

    return { ...network, trafficSignalControllers: [program.controller] };
}

/** Creates a T-junction with one kind of sign on the road that ends there. */
export function createControlledJunction(type: TrafficSignType): RoadNetwork {
    const network: RoadNetwork = createTJunction();
    const { id: nodeId } = getCenterNode(network);
    const { id: segmentId } = getSideRoad(network);
    const placement = createTrafficSignPlacements(
        network,
        buildLaneGraph(network),
    ).find(
        (candidate) =>
            candidate.nodeId === nodeId && candidate.segmentId === segmentId,
    );
    if (placement === undefined) throw new Error('Expected an approach.');

    const result = setTrafficSign(network, { ...placement, id: '', type });
    if (!result.success) throw new Error(result.error);

    return result.network;
}

/** Creates a street that ends in a paved circle around the origin. */
export function createTurningCircle(): RoadNetwork {
    const getRingPoint = (index: number, radius: number): RoadPoint => {
        const angle: number =
            Math.PI - (index * 2 * Math.PI) / TURNING_CIRCLE_SEGMENTS;

        return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
    };
    const nodes: readonly RoadNode[] = Array.from(
        { length: TURNING_CIRCLE_SEGMENTS },
        (_, index) => ({
            id: `circle-${index}`,
            point: getRingPoint(index, TURNING_CIRCLE_RADIUS),
        }),
    );
    const controlRadius: number =
        TURNING_CIRCLE_RADIUS / Math.cos(Math.PI / TURNING_CIRCLE_SEGMENTS);
    const ring: readonly RoadSegment[] = nodes.map(({ id }, index) => ({
        controlPoint: getRingPoint(index + 0.5, controlRadius),
        endNodeId: nodes[(index + 1) % nodes.length].id,
        id: `ring-${index}`,
        isTurningCircle: true,
        profile: 'one-way-one-lane',
        startNodeId: id,
    }));

    return {
        ...createRoadNetwork(),
        nodes: [...nodes, { id: 'start', point: { x: -6, z: 0 } }],
        segments: [
            {
                endNodeId: 'circle-0',
                id: 'street',
                profile: 'two-lane',
                startNodeId: 'start',
            },
            ...ring,
        ],
    };
}

export function createCrosswalk(): RoadNetwork {
    const network: RoadNetwork = createStraightRoad('two-lane');

    return expectNetwork(
        setSegmentCrosswalkMarking(
            network,
            network.segments[0].id,
            SAMPLE_HALF_LENGTH,
        ),
    );
}

/** Distance of a word from the start of the road that ends at a junction. */
const PAVEMENT_WORD_DISTANCE: number = 3.5;

/** Networks where the placement rules of the game accept a word. */
const WORD_NETWORKS: Readonly<
    Record<SupportedPavementWordTemplateId, () => RoadNetwork>
> = {
    // The word needs a lane with a single movement.
    ONLY: () => createTJunction('four-lane'),
    SLOW: createTJunction,
    STOP: () => createControlledJunction('stop'),
    STOP_AHEAD: () => createControlledJunction('stop'),
    YIELD_AHEAD: () => createControlledJunction('yield'),
};

export function createPavementWord(
    templateId: SupportedPavementWordTemplateId,
): RoadNetwork {
    const network: RoadNetwork = WORD_NETWORKS[templateId]();
    const segmentId: string = getSideRoad(network).id;

    return expectNetwork(
        setPavementWordMarking(network, {
            direction: 'forward',
            distanceAlongSegment: PAVEMENT_WORD_DISTANCE,
            id: createPavementWordMarkingId(
                segmentId,
                'forward',
                0,
                templateId,
                [],
            ),
            laneIndex: 0,
            segmentId,
            templateId,
        }),
    );
}

/** Gives all roads of a sample the same sidewalk. */
export function withSidewalks(
    network: RoadNetwork,
    type: SidewalkType,
): RoadNetwork {
    return network.segments.reduce(
        (result, { id }) => setRoadSidewalkType(result, id, type),
        network,
    );
}

/** Joins two streets with different sidewalks at the origin. */
export function createSidewalkChange(
    first: SidewalkType,
    second: SidewalkType,
): RoadNetwork {
    const network: RoadNetwork = createProfileChange('two-lane', 'two-lane');
    const [firstRoad, secondRoad] = network.segments;

    return setRoadSidewalkType(
        setRoadSidewalkType(network, firstRoad.id, first),
        secondRoad.id,
        second,
    );
}

/** Joins a side street with its own sidewalk to an urban street. */
export function createSidewalkJunction(type: SidewalkType): RoadNetwork {
    const network: RoadNetwork = createTJunction();

    return setRoadSidewalkType(network, getSideRoad(network).id, type);
}

function createRoads(
    profile: RoadProfile,
    lines: readonly Line[],
): RoadNetwork {
    return lines.reduce<RoadNetwork>(
        (network, [startX, startZ, endX, endZ]) => {
            const start: RoadPoint = { x: startX, z: startZ };
            const end: RoadPoint = { x: endX, z: endZ };

            return unwrap(
                insertRoadSegment(network, null, start, null, end, profile),
            );
        },
        createRoadNetwork(),
    );
}

function unwrap(result: ReturnType<typeof insertRoadSegment>): RoadNetwork {
    if (!result.success) throw new Error(result.error);

    return result.network;
}

function expectNetwork(network: RoadNetwork | null): RoadNetwork {
    if (network === null) throw new Error('Expected a valid road sample.');

    return network;
}

function getCenterNode({ nodes }: RoadNetwork): RoadNode {
    const node: RoadNode | undefined = nodes.find(
        ({ point }) => Math.hypot(point.x, point.z) < 0.01,
    );
    if (node === undefined) throw new Error('Expected a central junction.');

    return node;
}

function getPoint({ nodes }: RoadNetwork, nodeId: string): RoadPoint {
    const node: RoadNode | undefined = nodes.find(({ id }) => id === nodeId);
    if (node === undefined) throw new Error('Expected a road node.');

    return node.point;
}

/** Returns the road that ends at a T-junction. */
function getSideRoad(network: RoadNetwork): RoadSegment {
    const road: RoadSegment | undefined = network.segments.find(
        ({ startNodeId }) => getPoint(network, startNodeId).z === ARM_LENGTH,
    );
    if (road === undefined) throw new Error('Expected a side road.');

    return road;
}
