import type { RoadPoint } from '#/roads/model';
import type { ParkingPose } from '#/scenery/parking';
import type { CrossingBody } from '#/traffic/emergency/emergencyTraffic';
import {
    getParkingMotionPose,
    YARD_SPEED,
    type ParkingMotion,
} from '#/traffic/parking/parkingMotion';
import {
    createVehicleFootprint,
    isVehicleFootprintOverlapping,
    type VehicleFootprint,
} from '#/traffic/vehicles/vehicleFootprint';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import type { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { HeldArrival } from '#/traffic/vehicles/vehicleSimulationTypes';
import {
    getVehicleTypeDefinition,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';

/**
 * Describes a vehicle that moves beside the road or waits there for a gap.
 *
 * All times are relative, so that bodies of owners with different clocks can be
 * compared.
 */
export interface SiteBody {
    readonly isArriving: boolean;
    /** The vehicle has not started yet, and only departures wait for it. */
    readonly isWaiting: boolean;
    readonly motion: ParkingMotion;
    /** Time until the motion starts; negative while it runs. */
    readonly startsIn: number;
    readonly typeId: VehicleTypeId;
    readonly vehicleId: string;
}

const TIME_STEP_SECONDS: number = 0.1;
/**
 * Drivers may reach the turn a little later than expected, so the lane must stay
 * free for longer.
 */
const TIMING_RESERVE_SECONDS: number = 0.3;
/** Free room on every side, which also covers small timing errors. */
const SAFETY_MARGIN: number = 0.04;
/** Bodies farther away cannot meet during one motion. */
const RELEVANT_DISTANCE: number = 12;
/** The way between a lane and an entrance is not longer. */
const CROSSING_DISTANCE: number = 3.5;
const EXPECTED_ACCELERATION: number = 1.5;
const STANDSTILL_SPEED: number = 0.05;
const LANE_HALF_WIDTH: number = 0.32;

/**
 * Returns whether a vehicle can move along its whole path without touching
 * another one.
 *
 * A motion never stops halfway, so all future positions are known when it
 * starts. After its end, a vehicle stays where it is.
 */
function isSiteMotionClear(
    candidate: SiteBody,
    others: readonly SiteBody[],
): boolean {
    const start: ParkingPose = candidate.motion.path.poses[0];
    const relevant: readonly SiteBody[] = others.filter(
        ({ motion, vehicleId }) =>
            vehicleId !== candidate.vehicleId &&
            getDistance(motion.path.poses[0].position, start.position) <
                RELEVANT_DISTANCE,
    );
    const end: number = Math.max(...[candidate, ...relevant].map(getEnd));
    for (
        let time: number = 0;
        relevant.length > 0 && time < end + TIME_STEP_SECONDS;
        time += TIME_STEP_SECONDS
    ) {
        const body: VehicleFootprint = getFootprint(
            candidate,
            time,
            SAFETY_MARGIN,
        );
        if (
            relevant.some((other) =>
                isVehicleFootprintOverlapping(
                    body,
                    getFootprint(other, time, 0),
                ),
            )
        ) {
            return false;
        }
    }

    return true;
}

/** Returns the vehicles on the road and their way ahead. */
export type RoadTraffic = Pick<
    VehicleSimulation,
    | 'getEmergencyTurnArea'
    | 'getVehicles'
    | 'isHeldForExit'
    | 'isWaitingForEmergency'
    | 'previewVehicle'
>;

/**
 * Returns whether a path crosses the road without meeting the traffic there.
 *
 * A driver on the road may drive on or brake, so every position stays occupied
 * from the first moment at which the vehicle can be there. Followers are ignored
 * only for arrivals, where they brake for the vehicle leaving the lane.
 */
function isRoadCrossingClear(
    candidate: SiteBody,
    lanePose: ParkingPose,
    road: RoadTraffic,
    ignoredIds: ReadonlySet<string>,
    hasPriority: boolean,
): boolean {
    const end: number = getEnd(candidate);
    const bodies: readonly TimedFootprint[] = Array.from(
        { length: Math.ceil(end / TIME_STEP_SECONDS) + 1 },
        (_, index) => ({
            footprint: getFootprint(
                candidate,
                index * TIME_STEP_SECONDS,
                SAFETY_MARGIN,
            ),
            time: index * TIME_STEP_SECONDS,
        }),
    );

    return road
        .getVehicles()
        .filter(
            (vehicle) =>
                vehicle.position !== null &&
                vehicle.id !== candidate.vehicleId &&
                !ignoredIds.has(vehicle.id) &&
                getDistance(vehicle.position, lanePose.position) <
                    RELEVANT_DISTANCE &&
                !(candidate.isArriving && isBehindOnLane(vehicle, lanePose)),
        )
        .every((vehicle) =>
            getReachableFootprints(vehicle, road, end, hasPriority)
                .filter(
                    ({ footprint }) =>
                        getDistance(footprint.position, lanePose.position) <
                        CROSSING_DISTANCE,
                )
                .every(({ footprint, time }) =>
                    bodies.every(
                        (body) =>
                            body.time < time - TIMING_RESERVE_SECONDS ||
                            !isVehicleFootprintOverlapping(
                                body.footprint,
                                footprint,
                            ),
                    ),
                ),
        );
}

interface TimedFootprint {
    readonly footprint: VehicleFootprint;
    readonly time: number;
}

/** Returns the way ahead with the first moment at which it is reached. */
function getReachableFootprints(
    vehicle: Vehicle,
    road: RoadTraffic,
    seconds: number,
    hasPriority: boolean,
): readonly TimedFootprint[] {
    const { desiredSpeed, id, speed } = vehicle;
    const turnArea: VehicleFootprint | null = road.getEmergencyTurnArea(id);
    if (turnArea !== null) return [{ footprint: turnArea, time: 0 }];

    if (hasPriority && road.isHeldForExit(id)) {
        const footprint: VehicleFootprint | null =
            createVehicleFootprint(vehicle);
        return footprint === null ? [] : [{ footprint, time: 0 }];
    }

    // A driver who waits for an ambulance can drive on at any moment.
    const isMoving: boolean =
        speed > STANDSTILL_SPEED || road.isWaitingForEmergency(id);
    const footprints: TimedFootprint[] = [];
    for (
        let time: number = 0,
            distance: number = 0,
            currentSpeed: number = speed;
        time <= seconds;
        time += TIME_STEP_SECONDS
    ) {
        const ahead: Vehicle | null =
            distance === 0 ? vehicle : road.previewVehicle(id, distance);
        const footprint: VehicleFootprint | null =
            ahead === null ? null : createVehicleFootprint(ahead);
        if (footprint !== null) footprints.push({ footprint, time });
        if (!isMoving) break;

        currentSpeed = Math.min(
            Math.max(desiredSpeed, speed),
            currentSpeed + EXPECTED_ACCELERATION * TIME_STEP_SECONDS,
        );
        distance += currentSpeed * TIME_STEP_SECONDS;
    }

    return footprints;
}

function getEnd({ motion, startsIn }: SiteBody): number {
    return startsIn + motion.seconds;
}

function getFootprint(
    { isArriving, motion, startsIn, typeId }: SiteBody,
    time: number,
    margin: number,
): VehicleFootprint {
    const { length, width } = getVehicleTypeDefinition(typeId);

    return {
        ...getParkingMotionPose(
            { ...motion, startedAt: startsIn },
            time,
            isArriving,
        ),
        length: length + margin * 2,
        width: width + margin * 2,
    };
}

function isBehindOnLane(
    { headingRadians, position }: Vehicle,
    lanePose: ParkingPose,
): boolean {
    if (position === null) return false;

    const forwardX: number = Math.cos(lanePose.headingRadians);
    const forwardZ: number = Math.sin(lanePose.headingRadians);
    const x: number = position.x - lanePose.position.x;
    const z: number = position.z - lanePose.position.z;

    return (
        x * forwardX + z * forwardZ <= 0 &&
        Math.abs(x * forwardZ - z * forwardX) <= LANE_HALF_WIDTH &&
        Math.cos(headingRadians - lanePose.headingRadians) > 0
    );
}

function getDistance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
}

/** Creates the description of a motion for the vehicles of other owners. */
export function createSiteBody(
    { typeId, vehicleId }: Pick<SiteBody, 'typeId' | 'vehicleId'>,
    motion: ParkingMotion,
    now: number,
    { isArriving = false, isWaiting = false }: Partial<SiteBody> = {},
): SiteBody {
    return {
        isArriving,
        isWaiting,
        motion,
        startsIn: isWaiting ? 0 : motion.startedAt - now,
        typeId,
        vehicleId,
    };
}

/** Finds a free moment for motions between the road and a parking space. */
export interface SiteTrafficView {
    readonly bodies: readonly SiteBody[];
    readonly road: RoadTraffic;
}

/**
 * Returns whether a motion can start.
 *
 * A vehicle in its space also lets those go first that wait on the road, but a
 * vehicle that already stands at the exit or on the road does not. Otherwise,
 * two vehicles could wait for each other.
 */
export function canStartSiteMotion(
    candidate: SiteBody,
    { bodies, road }: SiteTrafficView,
    {
        hasPriority = false,
        lanePose = null,
        yieldsToWaiting = false,
    }: {
        /** Drivers on the road stop for this vehicle. */
        readonly hasPriority?: boolean;
        /** Position at which the path starts or ends on the road. */
        readonly lanePose?: ParkingPose | null;
        readonly yieldsToWaiting?: boolean;
    } = {},
): boolean {
    const moving: readonly SiteBody[] = bodies.filter(
        ({ isWaiting }) => !isWaiting,
    );

    return (
        isSiteMotionClear(candidate, yieldsToWaiting ? bodies : moving) &&
        (lanePose === null ||
            isRoadCrossingClear(
                candidate,
                lanePose,
                road,
                new Set(moving.map(({ vehicleId }) => vehicleId)),
                hasPriority,
            ))
    );
}

/** A driver decides at this distance whether the way off the road is free. */
const ARRIVAL_DECISION_DISTANCE: number = 0.6;
/** From here, a standing vehicle needs almost no time to its turn. */
const ARRIVAL_STANDING_DISTANCE: number = 0.1;
const ARRIVAL_STANDING_SECONDS: number = 0.15;
const ARRIVAL_MINIMUM_SPEED: number = 0.3;

/** A fast emergency vehicle needs this long to stop. */
const CROSSING_SECONDS: readonly number[] = [0, 0.5, 1, 1.5];

/** Returns the vehicles in motion beside the road for emergency vehicles. */
export function getCrossingBodies(
    bodies: readonly SiteBody[],
): readonly CrossingBody[] {
    return bodies
        .filter(({ isWaiting, startsIn }) => !isWaiting && startsIn <= 0)
        .map((body) => ({
            footprints: CROSSING_SECONDS.map((time) =>
                getFootprint(body, time, 0),
            ),
            vehicleId: body.vehicleId,
        }));
}

/** Distance after which the middle of a vehicle has left the lane. */
const TURN_OFF_DISTANCE: number = 0.75;

/** Returns the time in which a turning vehicle still blocks its lane. */
export function getTurnOffSeconds(typeId: VehicleTypeId): number {
    const { length } = getVehicleTypeDefinition(typeId);

    return (TURN_OFF_DISTANCE + length / 2) / YARD_SPEED;
}

/**
 * Returns the time until a vehicle turns off the road, or null while it is too
 * far away or stands behind another one.
 */
export function getArrivalDelay({
    distance,
    speed,
}: HeldArrival): number | null {
    if (distance <= ARRIVAL_STANDING_DISTANCE) return ARRIVAL_STANDING_SECONDS;

    return distance <= ARRIVAL_DECISION_DISTANCE &&
        speed >= ARRIVAL_MINIMUM_SPEED
        ? distance / speed
        : null;
}
