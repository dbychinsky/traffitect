import type { RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import {
    calculateCubicBezierPoint,
    calculateDistance,
    calculateRoadPathLength,
    interpolatePoint,
} from '#/roads/roadNetworkPrimitives';
import {
    DEPOT_GATE_CENTERS,
    DEPOT_LOT,
    DEPOT_PARKING,
    getDepotFrontDirection,
    getDepotParkingSpaces,
    getParkingSpaceX,
    toDepotWorldPoint,
    type DepotGateKind,
    type RoadServiceDepot,
} from '#/roadService/depot';
import {
    resolveDepotDriveways,
    type DepotDriveway,
} from '#/roadService/depotPlacement';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    findClosestLanePosition,
    type LanePositionSelection,
} from '#/traffic/lanes/laneInspection';
import type { RoutingLanePosition } from '#/traffic/routing/model';
import type {
    RoadsideAccess,
    RoadsidePath,
} from '#/traffic/vehicles/roadsideAccess';
import type { TurnSignalSide } from '#/traffic/vehicles/signals/vehicleSignals';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
    type VehiclePathMetrics,
} from '#/traffic/vehicles/vehiclePath';

/** Part of a driveway between a gate and its lane, ordered toward the lane. */
interface GateTurn {
    readonly lane: RoutingLanePosition;
    readonly points: readonly RoadPoint[];
    /** Length between the lane and the edge of the sidewalk. */
    readonly roadDistance: number;
    /** Side of the turn from the gate to the direction of the lane. */
    readonly side: TurnSignalSide;
}

type LotPoint = readonly [x: number, z: number];

const FRONT_Z: number = -DEPOT_LOT.depth / 2;
const CURVE_SAMPLES: number = 14;
/** Position of the control points on both legs of a turn. */
const CURVE_HANDLE: number = 0.6;
/** Lane length used by the turn at a gate. */
const LANE_TURN_LENGTH: number = 1;
const MINIMUM_LANE_TURN_LENGTH: number = 0.7;
/** Distance from the lane at which the turn starts on the driveway. */
const DRIVEWAY_TURN_LENGTH: number = 1;
/** Sidewalk and a small margin before the pavement. */
const YIELD_LINE_SETBACK: number = 0.35;
const LANE_SEARCH_STEP: number = 0.1;
const LANE_SEARCH_STEPS: number = 12;

/** Line on which vehicles drive along the lot, in depot coordinates. */
const AISLE_Z: number = -0.85;
/** Distance that a vehicle drives past its space before it backs in. */
const REVERSING_LENGTH: number = 1;

/**
 * Creates the way from a parking space through the exit to the nearest lane.
 *
 * Returns null while no lane is within reach of the exit.
 */
export function createDepotExit(
    network: RoadNetwork,
    graph: LaneGraph,
    depot: RoadServiceDepot,
    parkingSpaceId: string,
): RoadsideAccess | null {
    const spaceX: number | null = findParkingSpaceX(depot, parkingSpaceId);
    const turn: GateTurn | null = createGateTurn(network, graph, depot, 'exit');
    if (spaceX === null || turn === null) return null;

    const gateX: number = DEPOT_GATE_CENTERS.exit;
    const spaceFrontZ: number = DEPOT_PARKING.centerZ - DEPOT_PARKING.depth / 2;
    const lotPoints: readonly LotPoint[] = [
        [spaceX, DEPOT_PARKING.centerZ],
        ...createCurve(
            [spaceX, spaceFrontZ],
            [spaceX, spaceFrontZ - 1.3],
            [gateX, FRONT_Z + 1.3],
            [gateX, FRONT_Z],
        ),
    ];

    return {
        id: `${depot.id}-exit`,
        lane: turn.lane,
        paths: [
            {
                isReversed: false,
                points: [
                    ...toWorld(depot, lotPoints.slice(0, -1)),
                    ...turn.points,
                ],
            },
        ],
        roadDistance: turn.roadDistance,
        turn: turn.side,
    };
}

/**
 * Creates the way from the nearest lane through the entrance to a parking
 * space.
 *
 * The vehicle passes its space and backs in, so it stands ready to leave.
 * Returns null while no lane is within reach of the entrance.
 */
export function createDepotEntrance(
    network: RoadNetwork,
    graph: LaneGraph,
    depot: RoadServiceDepot,
    parkingSpaceId: string,
): RoadsideAccess | null {
    const spaceX: number | null = findParkingSpaceX(depot, parkingSpaceId);
    const turn: GateTurn | null = createGateTurn(
        network,
        graph,
        depot,
        'entrance',
    );
    if (spaceX === null || turn === null) return null;

    const gateX: number = DEPOT_GATE_CENTERS.entrance;
    const reversingX: number = spaceX + REVERSING_LENGTH;
    const spaceFrontZ: number = DEPOT_PARKING.centerZ - DEPOT_PARKING.depth / 2;
    const forward: RoadsidePath = {
        isReversed: false,
        points: [
            ...[...turn.points].reverse(),
            ...toWorld(depot, [
                ...createCurve(
                    [gateX, FRONT_Z + 0.2],
                    [gateX, AISLE_Z - 0.4],
                    [gateX + 0.4, AISLE_Z],
                    [gateX + 1.25, AISLE_Z],
                ),
                [reversingX, AISLE_Z],
            ]),
        ],
    };
    const backward: RoadsidePath = {
        isReversed: true,
        points: toWorld(depot, [
            ...createCurve(
                [reversingX, AISLE_Z],
                [spaceX + 0.4, AISLE_Z],
                [spaceX, AISLE_Z + 0.4],
                [spaceX, spaceFrontZ - 0.1],
            ),
            [spaceX, DEPOT_PARKING.centerZ],
        ]),
    };

    return {
        id: `${depot.id}-entrance`,
        lane: turn.lane,
        paths: [forward, backward],
        roadDistance: turn.roadDistance,
        // The way into the lot mirrors the way out of it.
        turn: turn.side,
    };
}

function createGateTurn(
    network: RoadNetwork,
    graph: LaneGraph,
    depot: RoadServiceDepot,
    kind: DepotGateKind,
): GateTurn | null {
    const driveway: DepotDriveway | undefined = resolveDepotDriveways(
        network,
        depot,
    ).find((item) => item.kind === kind);
    if (driveway === undefined) return null;

    const front: RoadPoint = getDepotFrontDirection(depot);
    const gate: RoadPoint = toDepotWorldPoint(
        depot,
        DEPOT_GATE_CENTERS[kind],
        FRONT_Z,
    );
    const edge: RoadPoint = interpolatePoint(
        driveway.roadLeft,
        driveway.roadRight,
        0.5,
    );
    const nearest: LanePositionSelection | null = findNearestLane(
        graph,
        edge,
        front,
    );
    const lane: Lane | undefined = graph.lanes.find(
        ({ id }) => id === nearest?.laneId,
    );
    const metrics: VehiclePathMetrics | null =
        lane === undefined ? null : createVehiclePathMetrics(lane.centerline);
    if (nearest === null || metrics === null) return null;

    const isExit: boolean = kind === 'exit';
    const availableLength: number = isExit
        ? metrics.length - nearest.distance
        : nearest.distance;
    const turnLength: number = Math.min(LANE_TURN_LENGTH, availableLength);
    if (turnLength < MINIMUM_LANE_TURN_LENGTH) return null;

    const laneDistance: number =
        nearest.distance + (isExit ? turnLength : -turnLength);
    const { headingRadians, position } = sampleVehiclePath(
        metrics,
        laneDistance,
    );
    // Along the lane for an exit, against it for the mirrored entrance.
    const sign: number = isExit ? 1 : -1;
    const direction: RoadPoint = {
        x: Math.cos(headingRadians) * sign,
        z: Math.sin(headingRadians) * sign,
    };
    const drivewayLength: number = calculateDistance(gate, nearest.point);
    const straightLength: number = Math.max(
        drivewayLength - DRIVEWAY_TURN_LENGTH,
        0,
    );
    const curveLength: number = drivewayLength - straightLength;
    const curveStart: RoadPoint = move(gate, front, straightLength);
    const curve: readonly RoadPoint[] = sampleCurve(
        curveStart,
        move(curveStart, front, curveLength * CURVE_HANDLE),
        move(position, direction, -turnLength * CURVE_HANDLE),
        position,
    );
    const points: readonly RoadPoint[] =
        straightLength > 0 ? [gate, ...curve] : curve;
    const yieldDistance: number = Math.max(
        0,
        Math.min(
            calculateDistance(gate, edge) - YIELD_LINE_SETBACK,
            straightLength,
        ),
    );
    const cross: number =
        (front.x * direction.z - front.z * direction.x) * sign;

    return {
        lane: { distance: laneDistance, laneId: nearest.laneId },
        points,
        roadDistance: calculateRoadPathLength(points) - yieldDistance,
        // Headings grow clockwise from above. Both gates lie on the same side
        // of the lane, so an entry turns to the same side as an exit.
        side: cross > 0 ? 'right' : 'left',
    };
}

/** Looks from the edge of the pavement toward the road. */
function findNearestLane(
    graph: LaneGraph,
    edge: RoadPoint,
    front: RoadPoint,
): LanePositionSelection | null {
    for (let step: number = 1; step <= LANE_SEARCH_STEPS; step += 1) {
        const lane: LanePositionSelection | null = findClosestLanePosition(
            graph.lanes,
            move(edge, front, step * LANE_SEARCH_STEP),
        );
        if (lane !== null) return lane;
    }

    return null;
}

function findParkingSpaceX(
    depot: RoadServiceDepot,
    parkingSpaceId: string,
): number | null {
    const index: number = getDepotParkingSpaces(depot).findIndex(
        ({ id }) => id === parkingSpaceId,
    );

    return index < 0 ? null : getParkingSpaceX(index);
}

function createCurve(
    start: LotPoint,
    firstControl: LotPoint,
    secondControl: LotPoint,
    end: LotPoint,
): readonly LotPoint[] {
    const [first, second, third, last] = [
        start,
        firstControl,
        secondControl,
        end,
    ].map(([x, z]) => ({ x, z }));

    return sampleCurve(first, second, third, last).map(({ x, z }) => [x, z]);
}

function sampleCurve(
    start: RoadPoint,
    firstControl: RoadPoint,
    secondControl: RoadPoint,
    end: RoadPoint,
): readonly RoadPoint[] {
    return Array.from({ length: CURVE_SAMPLES + 1 }, (_, index) =>
        calculateCubicBezierPoint(
            start,
            firstControl,
            secondControl,
            end,
            index / CURVE_SAMPLES,
        ),
    );
}

function toWorld(
    depot: RoadServiceDepot,
    points: readonly LotPoint[],
): readonly RoadPoint[] {
    return points.map(([x, z]) => toDepotWorldPoint(depot, x, z));
}

function move(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}
