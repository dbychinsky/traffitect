import type { RoadPoint } from '#/roads/model';
import type { LateralPosition } from '#/traffic/emergency/lateralPosition';
import type { RoutingLanePosition } from '#/traffic/routing/model';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import type { ParkingPath } from '#/traffic/parking/parkingPath';

/**
 * Describes a trip to an emergency. The route of the vehicle ends at the scene.
 */
export interface EmergencyCall {
    /** The vehicle drives back with a patient, beacons, and priority. */
    readonly bringsPatient?: boolean;
    /** The trip ends beside the road and not at a scene on the road. */
    readonly endsAtSite?: boolean;
    /**
     * Keeps driving from one point to the next without beacons and priority,
     * until the roads do not allow it.
     */
    readonly patrol?: Patrol;
    /** Lane positions from which the vehicle can enter its base. */
    readonly returnTo: readonly RoutingLanePosition[];
    /** Time that the vehicle stands at the scene. */
    readonly sceneSeconds: number;
    /**
     * Stop across the street from the end of the route. The vehicle turns
     * around there and drives on to it.
     */
    readonly sceneAfterTurn?: RoutingLanePosition;
}

/** The round of a patrol car. */
export interface Patrol {
    /** Selects the point after the first one. */
    readonly firstLeg: number;
    /** Places near dead ends at which the car turns around. */
    readonly points: readonly RoutingLanePosition[];
}

export type EmergencyPhase =
    /** Drives on its round as an ordinary vehicle. */
    | 'patrolling'
    /** Drives to the scene with beacons and has priority. */
    | 'responding'
    /** Stands at the scene. */
    | 'at-scene'
    /** Turns around on the road, because no road leads back. */
    | 'turning'
    /** Drives with priority to a site beside the road. */
    | 'transporting'
    /**
     * Drives back as an ordinary vehicle. On a trip with priority, this is only
     * the last part before the entrance of the site.
     */
    | 'returning';

/** Contains the way of a vehicle that turns around, and its next route. */
export interface EmergencyTurn {
    /** Middle of the part of the road that the turn needs. */
    readonly center: RoadPoint;
    /** Half of the length of that part. */
    readonly halfLength: number;
    readonly halfWidth: number;
    /** Direction of the lane at the scene. */
    readonly headingRadians: number;
    /** The vehicle turns before its scene and not to drive back. */
    readonly leadsToScene: boolean;
    readonly path: ParkingPath;
    readonly route: VehicleRoute;
    distance: number;
    /** Drives back to its start, because another vehicle needs the way. */
    isReversing: boolean;
    speed: number;
}

/**
 * Contains the mutable state of a vehicle with priority.
 */
export interface EmergencyDrive {
    readonly call: EmergencyCall;
    phase: EmergencyPhase;
    remainingSceneSeconds: number;
    /** Counts the points of a patrol. */
    patrolLeg: number;
    /** Stop that the vehicle still has to turn around for. */
    sceneAhead: RoutingLanePosition | null;
    /** Chosen lateral position in the lane, or in the lane beside it. */
    targetOffset: number;
    /** Time for which the vehicle has not moved. */
    blockedSeconds: number;
    /** Time in which standing drivers move closer to the edge of the road. */
    squeezeSeconds: number;
    /** Time in which others may drive on to resolve a jam. */
    yieldPauseSeconds: number;
    turn: EmergencyTurn | null;
    /** Next route, if the vehicle can leave the scene without a turn. */
    wayBack: VehicleRoute | null;
}

export function createEmergencyDrive(call: EmergencyCall): EmergencyDrive {
    return {
        blockedSeconds: 0,
        call,
        patrolLeg: call.patrol?.firstLeg ?? 0,
        phase: getFirstPhase(call),
        remainingSceneSeconds: call.sceneSeconds,
        sceneAhead: call.sceneAfterTurn ?? null,
        squeezeSeconds: 0,
        targetOffset: 0,
        turn: null,
        wayBack: null,
        yieldPauseSeconds: 0,
    };
}

function getFirstPhase({ endsAtSite, patrol }: EmergencyCall): EmergencyPhase {
    if (patrol !== undefined) return 'patrolling';

    return endsAtSite === true ? 'transporting' : 'responding';
}

/** Returns whether the beacons of a vehicle flash. */
export function hasActiveBeacons(drive: EmergencyDrive | undefined): boolean {
    return (
        drive !== undefined &&
        drive.call.patrol === undefined &&
        (drive.phase !== 'returning' ||
            drive.call.bringsPatient === true ||
            drive.call.endsAtSite === true)
    );
}

/** Returns whether a vehicle drives past the other ones. */
export function isDrivingWithPriority(
    drive: EmergencyDrive | undefined,
): boolean {
    return drive?.phase === 'responding' || drive?.phase === 'transporting';
}

/** From this offset a vehicle no longer leads the vehicles in its lane. */
export const BESIDE_LANE_OFFSET: number = 0.25;

/** Returns whether a vehicle passes the vehicles in its lane from outside. */
export function isPassingBesideLane({
    dynamics,
    emergency,
}: {
    readonly dynamics: { readonly lateral?: LateralPosition };
    readonly emergency?: EmergencyDrive;
}): boolean {
    return (
        isDrivingWithPriority(emergency) &&
        Math.abs(dynamics.lateral?.offset ?? 0) > BESIDE_LANE_OFFSET
    );
}
