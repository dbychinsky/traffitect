import type { RoadPoint } from '#/roads/model';
import type {
    RoadsideAccess,
    RoadsidePath,
    RoadsideTrip,
} from '#/traffic/vehicles/roadsideAccess';
import type { VehicleRoutePath } from '#/traffic/vehicles/routePaths';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import {
    getRequiredVehicleCenterDistance,
    getRequiredVehicleStopClearance,
} from '#/traffic/vehicles/vehicleMotionPlanning';
import {
    createPathSection,
    createVehiclePathMetrics,
    type VehiclePathMetrics,
} from '#/traffic/vehicles/vehiclePath';
import {
    getAbsoluteLaneProgress,
    getRoadsideLaneClaim,
    getRouteDistanceToLanePosition,
} from '#/traffic/vehicles/vehicleRouteProgress';
import {
    DISTANCE_EPSILON,
    STANDSTILL_SPEED,
} from '#/traffic/vehicles/vehicleSimulationConstants';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

/** Speed on a private lot and on its driveways. */
export const ROADSIDE_SPEED: number = 0.7;
/** Lowest speed before a stop, so that a vehicle always reaches the point. */
const CREEP_SPEED: number = 0.1;
/** Gentle braking before the end of a route. */
const APPROACH_DECELERATION: number = 1.5;
/** Time that traffic behind a merging vehicle gets to react. */
const MERGE_REACTION_SECONDS: number = 1.5;
/** Distance from the yield line at which a vehicle looks for a gap. */
const MERGE_DECISION_DISTANCE: number = 0.25;
/** A vehicle this close to the end of its last path stands on its place. */
const PARKED_DISTANCE: number = 0.02;

/**
 * Creates the physical paths of an access.
 */
export function createRoadsideRoutePaths(
    access: RoadsideAccess,
): readonly VehicleRoutePath[] {
    return access.paths.flatMap((path, index) => {
        const routePath: VehicleRoutePath | null = createRoadsideRoutePath(
            `${access.id}:${index}`,
            path,
        );

        return routePath === null ? [] : [routePath];
    });
}

/**
 * Creates the way back along an already driven part of an exit.
 */
export function createBackingRoutePath(
    access: RoadsideAccess,
    drivenDistance: number,
): VehicleRoutePath | null {
    const points: readonly RoadPoint[] | null = createPathSection(
        access.paths[0].points,
        0,
        drivenDistance,
    );

    return points === null
        ? null
        : createRoadsideRoutePath(`${access.id}:back`, {
              isReversed: true,
              points: [...points].reverse(),
          });
}

/**
 * Returns the distance to the line where a leaving vehicle gives way.
 */
export function getYieldLineDistance(
    runtime: VehicleRuntime,
    trip: RoadsideTrip,
): number {
    return Math.max(
        getRemainingPathDistance(runtime) - trip.exit.roadDistance,
        0,
    );
}

/**
 * Returns whether a leaving vehicle is close enough to look for a gap.
 */
export function isAtYieldLine(
    runtime: VehicleRuntime,
    trip: RoadsideTrip,
): boolean {
    return (
        getYieldLineDistance(runtime, trip) <=
        getRequiredVehicleStopClearance(runtime.currentVehicle) +
            MERGE_DECISION_DISTANCE
    );
}

/**
 * Returns whether a leaving vehicle can join its lane.
 *
 * Moving traffic keeps enough distance to react and brake comfortably. A
 * vehicle joins in front of standing traffic when there is room for it.
 */
export function hasMergeGap(
    runtime: VehicleRuntime,
    trip: RoadsideTrip,
    vehicles: Iterable<VehicleRuntime>,
): boolean {
    const { distance: joinDistance, laneId } = trip.exit.lane;
    const claimDistance: number =
        joinDistance - getRemainingPathDistance(runtime);
    const vehicle: Vehicle = runtime.currentVehicle;

    for (const other of vehicles) {
        const otherVehicle: Vehicle = other.currentVehicle;
        if (otherVehicle.id === vehicle.id || otherVehicle.path === null) {
            continue;
        }
        if (
            other.laneChange !== null &&
            [other.laneChange.sourceLaneId, other.laneChange.targetLaneId].some(
                (id) => id === laneId,
            )
        ) {
            return false;
        }

        const required: number = getRequiredVehicleCenterDistance(
            otherVehicle,
            vehicle,
        );
        if (
            otherVehicle.path.kind === 'lane' &&
            otherVehicle.path.id === laneId
        ) {
            const laneProgress: number = getAbsoluteLaneProgress(other);
            const hasPassed: boolean =
                laneProgress - joinDistance >=
                getRequiredVehicleCenterDistance(vehicle, otherVehicle);
            if (hasPassed) continue;
            if (laneProgress > claimDistance - required) return false;
        }

        const distance: number | null = getRouteDistanceToLanePosition(
            other,
            laneId,
            claimDistance,
        );
        if (distance === null) continue;

        const speed: number = otherVehicle.speed;
        const reserve: number =
            speed <= STANDSTILL_SPEED
                ? 0
                : speed * MERGE_REACTION_SECONDS +
                  speed ** 2 /
                      (2 * otherVehicle.comfortableBrakingDeceleration);
        if (distance < required + reserve) return false;
    }

    return true;
}

/**
 * Returns the highest speed that the current part of a trip allows.
 */
export function getRoadsideSpeedLimit(
    runtime: VehicleRuntime,
    trip: RoadsideTrip,
): number {
    if (trip.stage === 'leaving' || trip.stage === 'merging') {
        return ROADSIDE_SPEED;
    }
    if (trip.stage === 'road') {
        const endSpeed: number = isHoldingAtRouteEnd(trip) ? 0 : ROADSIDE_SPEED;

        return Math.min(
            runtime.dynamics.normalDesiredSpeed,
            getApproachSpeed(getRemainingRouteDistance(runtime), endSpeed),
        );
    }

    // The vehicle stops before it changes direction and on its place.
    return Math.min(
        ROADSIDE_SPEED,
        getApproachSpeed(getRemainingPathDistance(runtime), CREEP_SPEED),
    );
}

/**
 * Returns whether a vehicle stops on the road at the end of its route.
 */
export function isHoldingAtRouteEnd(trip: RoadsideTrip): boolean {
    return trip.entrance === null || trip.routeState !== 'planned';
}

/**
 * Returns whether a vehicle has stopped at the end of its route.
 */
export function hasReachedRouteEnd(runtime: VehicleRuntime): boolean {
    return (
        runtime.currentVehicle.speed <= STANDSTILL_SPEED &&
        getRemainingRouteDistance(runtime) <= PARKED_DISTANCE
    );
}

/**
 * Returns whether a vehicle stands on its place beside the road.
 */
export function isOnRoadsidePlace(
    runtime: VehicleRuntime,
    { stage }: RoadsideTrip,
): boolean {
    return (
        (stage === 'entering' || stage === 'backing') &&
        runtime.routeStepIndex === runtime.routePaths.length - 1 &&
        getRemainingPathDistance(runtime) <= PARKED_DISTANCE
    );
}

/**
 * Returns whether the vehicle or its tail is still in the traffic.
 */
export function isTurningIntoEntrance(runtime: VehicleRuntime): boolean {
    return (
        runtime.trip?.stage === 'entering' &&
        getRoadsideLaneClaim(runtime) !== null
    );
}

/**
 * Returns the distance to the end of the current route.
 */
export function getRemainingRouteDistance(runtime: VehicleRuntime): number {
    let distance: number = getRemainingPathDistance(runtime);
    for (
        let index: number = runtime.routeStepIndex + 1;
        index < runtime.routePaths.length;
        index += 1
    ) {
        distance += runtime.routePaths[index].metrics.length;
    }

    return distance;
}

function getRemainingPathDistance(runtime: VehicleRuntime): number {
    const path: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex];
    const remaining: number =
        (path?.metrics.length ?? 0) - runtime.currentVehicle.progress;

    return remaining <= DISTANCE_EPSILON ? 0 : remaining;
}

function getApproachSpeed(distance: number, endSpeed: number): number {
    return Math.sqrt(endSpeed ** 2 + 2 * APPROACH_DECELERATION * distance);
}

function createRoadsideRoutePath(
    id: string,
    { isReversed, points }: RoadsidePath,
): VehicleRoutePath | null {
    const metrics: VehiclePathMetrics | null = createVehiclePathMetrics(points);

    return metrics === null
        ? null
        : { isReversed, metrics, step: { id, kind: 'access' } };
}
