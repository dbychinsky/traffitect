import type { RoadPoint } from '#/roads/model';
import type { Lane } from '#/traffic/lanes/laneGraph';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import {
    estimateVehicleTravelTimeSeconds,
    getRequiredVehicleCenterDistance,
} from '#/traffic/vehicles/vehicleMotionPlanning';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
    type VehiclePathMetrics,
} from '#/traffic/vehicles/vehiclePath';
import { getAbsoluteLaneProgress } from '#/traffic/vehicles/vehicleRouteProgress';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

/**
 * Describes a proposed maneuver and the current traffic snapshot.
 */
export interface LaneChangeAdmissionRequest {
    readonly source: Lane;
    readonly target: Lane;
    readonly maneuver: VehiclePathMetrics;
    readonly vehicle: VehicleRuntime;
    readonly vehicles: readonly VehicleRuntime[];
}

/**
 * Reports whether the modeled gaps permit a maneuver.
 */
export type LaneChangeAdmissionResult =
    | { readonly success: true }
    | {
          readonly success: false;
          readonly reason:
              | 'invalid-admission-geometry'
              | 'unsafe-source-leader'
              | 'unsafe-target-leader'
              | 'unsafe-target-follower'
              | 'unresolved-active-maneuver'
              | 'unresolved-approaching-traffic';
      };

const SAMPLE_INTERVAL_SECONDS: number = 0.1;
const SAMPLE_INTERVAL_DISTANCE: number = 0.1;
const MAXIMUM_ADMISSION_HORIZON_SECONDS: number = 60;
const POSITION_TOLERANCE: number = 0.0001;

/**
 * Conservatively evaluates current and predicted gaps on both involved lanes.
 *
 * This is not a reservation or a substitute for collision checking.
 * The caller must re-evaluate the snapshot before lateral movement.
 */
export function evaluateLaneChangeAdmission(
    request: LaneChangeAdmissionRequest,
): LaneChangeAdmissionResult {
    const sourceMetrics = createVehiclePathMetrics(request.source.centerline);
    const targetMetrics = createVehiclePathMetrics(request.target.centerline);
    const vehicle = request.vehicle.currentVehicle;
    const duration: number = estimateVehicleTravelTimeSeconds(
        vehicle,
        request.maneuver.length,
    );
    if (
        sourceMetrics === null ||
        targetMetrics === null ||
        !Number.isFinite(sourceMetrics.length) ||
        !Number.isFinite(targetMetrics.length) ||
        sourceMetrics.length <= 0 ||
        targetMetrics.length <= 0 ||
        !Number.isFinite(request.maneuver.length) ||
        request.maneuver.length <= 0 ||
        !hasValidDynamics(vehicle) ||
        !Number.isFinite(duration) ||
        duration > MAXIMUM_ADMISSION_HORIZON_SECONDS ||
        request.source.segmentId !== request.target.segmentId ||
        request.source.direction !== request.target.direction ||
        Math.abs(request.source.index - request.target.index) !== 1 ||
        vehicle.path?.kind !== 'lane' ||
        vehicle.path.id !== request.source.id ||
        request.vehicle.routePaths[request.vehicle.routeStepIndex]?.step.id !==
            request.source.id ||
        vehicle.position === null
    ) {
        return { success: false, reason: 'invalid-admission-geometry' };
    }
    if (!matchesPosition(vehicle.position, request.maneuver.points[0])) {
        return { success: false, reason: 'invalid-admission-geometry' };
    }

    const orderedVehicles: VehicleRuntime[] = [...request.vehicles].sort(
        (first, second) =>
            first.currentVehicle.id.localeCompare(second.currentVehicle.id),
    );
    for (const other of orderedVehicles) {
        if (
            other.currentVehicle.id === vehicle.id ||
            other.currentVehicle.movementState === 'completed' ||
            other.currentVehicle.movementState === 'unavailable'
        ) {
            continue;
        }
        const result = evaluateOtherVehicle(
            request,
            other,
            sourceMetrics,
            targetMetrics,
        );
        if (!result.success) return result;
    }
    return { success: true };
}

function evaluateOtherVehicle(
    request: LaneChangeAdmissionRequest,
    other: VehicleRuntime,
    sourceMetrics: VehiclePathMetrics,
    targetMetrics: VehiclePathMetrics,
): LaneChangeAdmissionResult {
    const otherVehicle: Vehicle = other.currentVehicle;
    if (
        other.laneChange !== null &&
        [other.laneChange.sourceLaneId, other.laneChange.targetLaneId].some(
            (laneId) =>
                laneId === request.source.id || laneId === request.target.id,
        )
    ) {
        return { success: false, reason: 'unresolved-active-maneuver' };
    }
    const path = otherVehicle.path;
    const isSource: boolean =
        path?.kind === 'lane' && path.id === request.source.id;
    const isTarget: boolean =
        path?.kind === 'lane' && path.id === request.target.id;
    if (path === null || (!isSource && !isTarget)) {
        return evaluateApproachingVehicle(request, other, targetMetrics);
    }
    if (!hasValidDynamics(otherVehicle)) {
        return { success: false, reason: 'invalid-admission-geometry' };
    }
    if (other.routePaths[other.routeStepIndex]?.step.id !== path.id) {
        return { success: false, reason: 'invalid-admission-geometry' };
    }
    const otherMetrics = isSource ? sourceMetrics : targetMetrics;
    const egoStart = projectDistance(otherMetrics, request.maneuver.points[0]);
    const otherStart = getAbsoluteLaneProgress(other);
    if (
        egoStart === null ||
        otherStart < 0 ||
        otherStart > otherMetrics.length ||
        otherVehicle.position === null ||
        !matchesPosition(
            otherVehicle.position,
            sampleVehiclePath(otherMetrics, otherStart).position,
        )
    ) {
        return { success: false, reason: 'invalid-admission-geometry' };
    }
    const isLeader: boolean = otherStart >= egoStart;
    if (isSource && !isLeader) return { success: true };
    // A driver in the flow follows closely. The leader of the lane that the
    // driver leaves therefore counts only until the vehicle is beside it.
    const isSafe: boolean =
        isSource && request.vehicle.dynamics.aggression !== undefined
            ? leavesLaneBehindLeader(
                  request,
                  otherVehicle,
                  otherMetrics,
                  otherStart,
              )
            : hasSafePredictedGap(
                  request,
                  other,
                  otherMetrics,
                  otherStart,
                  isLeader,
              );
    if (isSafe) return { success: true };
    return {
        success: false,
        reason: isSource
            ? 'unsafe-source-leader'
            : isLeader
              ? 'unsafe-target-leader'
              : 'unsafe-target-follower',
    };
}

/**
 * Checks that a vehicle moves out from behind its leader before it comes closer
 * than the minimum gap. The vehicle is at least as fast as the leader here.
 *
 * The vehicle still follows both lanes during the maneuver, so it slows down if
 * the leader brakes.
 */
function leavesLaneBehindLeader(
    { maneuver, vehicle }: LaneChangeAdmissionRequest,
    leader: Vehicle,
    laneMetrics: VehiclePathMetrics,
    leaderStart: number,
): boolean {
    const ego: Vehicle = vehicle.currentVehicle;
    const minimumDistance: number =
        (ego.length + leader.length) / 2 + ego.minimumFollowingGap;
    const clearOffset: number = (ego.width + leader.width) / 2;
    const leaderShare: number =
        leader.speed > 0 ? leader.speed / Math.max(ego.speed, leader.speed) : 0;
    // Steps of time would never end for a vehicle that has almost stopped.
    const count: number = Math.max(
        1,
        Math.ceil(maneuver.length / SAMPLE_INTERVAL_DISTANCE),
    );
    for (let index: number = 0; index <= count; index += 1) {
        const distance: number = (maneuver.length * index) / count;
        const position: RoadPoint = sampleVehiclePath(
            maneuver,
            distance,
        ).position;
        const along: number | null = projectDistance(laneMetrics, position);
        if (along === null) return false;
        const lanePoint: RoadPoint = sampleVehiclePath(
            laneMetrics,
            along,
        ).position;
        if (
            Math.hypot(position.x - lanePoint.x, position.z - lanePoint.z) >=
            clearOffset
        ) {
            return true;
        }
        if (leaderStart + leaderShare * distance - along < minimumDistance) {
            return false;
        }
    }

    return true;
}

function hasSafePredictedGap(
    request: LaneChangeAdmissionRequest,
    other: VehicleRuntime,
    otherMetrics: VehiclePathMetrics,
    otherStart: number,
    isLeader: boolean,
): boolean {
    const ego: Vehicle = request.vehicle.currentVehicle;
    const otherVehicle: Vehicle = other.currentVehicle;
    const duration: number = estimateVehicleTravelTimeSeconds(
        ego,
        request.maneuver.length,
    );
    const count: number = Math.max(
        1,
        Math.ceil(duration / SAMPLE_INTERVAL_SECONDS),
    );
    const interval: number = duration / count;
    const intervalAllowance: number =
        (Math.max(ego.speed, ego.desiredSpeed) +
            Math.max(otherVehicle.speed, otherVehicle.desiredSpeed)) *
        interval;
    for (let index = 0; index <= count; index += 1) {
        const time: number = (duration * index) / count;
        const egoSpeed: number = isLeader
            ? acceleratedSpeed(ego, time)
            : brakingSpeed(ego, time);
        const otherSpeed: number = isLeader
            ? brakingSpeed(otherVehicle, time)
            : acceleratedSpeed(otherVehicle, time);
        const egoDistance: number = isLeader
            ? acceleratedDistance(ego, time)
            : brakingDistance(ego, time);
        const otherDistance: number = isLeader
            ? brakingDistance(otherVehicle, time)
            : acceleratedDistance(otherVehicle, time);
        const egoPosition = sampleVehiclePath(
            request.maneuver,
            egoDistance,
        ).position;
        const egoAlong = projectDistance(otherMetrics, egoPosition);
        const otherAlong: number = Math.min(
            otherMetrics.length,
            otherStart + otherDistance,
        );
        if (egoAlong === null) return false;
        const follower: Vehicle = isLeader ? ego : otherVehicle;
        const leader: Vehicle = isLeader ? otherVehicle : ego;
        const followerSpeed: number = isLeader ? egoSpeed : otherSpeed;
        const leaderSpeed: number = isLeader ? otherSpeed : egoSpeed;
        const brakingReserve: number = Math.max(
            0,
            followerSpeed ** 2 / (2 * follower.comfortableBrakingDeceleration) -
                leaderSpeed ** 2 / (2 * leader.comfortableBrakingDeceleration),
        );
        const gap: number = isLeader
            ? otherAlong - egoAlong
            : egoAlong - otherAlong;
        if (
            gap <
            getRequiredVehicleCenterDistance(follower, leader) +
                brakingReserve +
                intervalAllowance
        ) {
            return false;
        }
    }
    return true;
}

function matchesPosition(first: RoadPoint, second: RoadPoint): boolean {
    return (
        Math.hypot(first.x - second.x, first.z - second.z) <= POSITION_TOLERANCE
    );
}

/**
 * Evaluates a vehicle that has not reached the involved lanes yet.
 *
 * It enters the target lane behind the maneuver, so it needs the same predicted
 * gap as a follower that is already there. Its distance to the lane counts as a
 * negative lane position. A vehicle that enters the source lane follows the
 * maneuvering vehicle, like any other follower on that lane.
 */
function evaluateApproachingVehicle(
    request: LaneChangeAdmissionRequest,
    other: VehicleRuntime,
    targetMetrics: VehiclePathMetrics,
): LaneChangeAdmissionResult {
    const upcomingPaths = other.routePaths.slice(other.routeStepIndex + 1);
    const targetIndex: number = upcomingPaths.findIndex(
        (path) =>
            path.step.kind === 'lane' && path.step.id === request.target.id,
    );
    if (targetIndex < 0) return { success: true };

    const currentPath = other.routePaths[other.routeStepIndex];
    const entryPoint: RoadPoint | undefined =
        upcomingPaths[targetIndex]?.metrics.points[0];
    const entryDistance: number | null =
        entryPoint === undefined
            ? null
            : projectDistance(targetMetrics, entryPoint);
    if (
        currentPath === undefined ||
        entryDistance === null ||
        !hasValidDynamics(other.currentVehicle)
    ) {
        return { success: false, reason: 'unresolved-approaching-traffic' };
    }

    const distanceToLane: number = upcomingPaths
        .slice(0, targetIndex)
        .reduce(
            (distance, path) => distance + path.metrics.length,
            Math.max(
                0,
                currentPath.metrics.length - other.currentVehicle.progress,
            ),
        );
    return hasSafePredictedGap(
        request,
        other,
        targetMetrics,
        entryDistance - distanceToLane,
        false,
    )
        ? { success: true }
        : { success: false, reason: 'unresolved-approaching-traffic' };
}

function hasValidDynamics(vehicle: Vehicle): boolean {
    return (
        Number.isFinite(vehicle.speed) &&
        vehicle.speed >= 0 &&
        Number.isFinite(vehicle.desiredSpeed) &&
        vehicle.desiredSpeed >= 0 &&
        Number.isFinite(vehicle.maximumAcceleration) &&
        vehicle.maximumAcceleration >= 0 &&
        Number.isFinite(vehicle.comfortableBrakingDeceleration) &&
        vehicle.comfortableBrakingDeceleration > 0 &&
        Number.isFinite(vehicle.minimumFollowingGap) &&
        vehicle.minimumFollowingGap >= 0 &&
        Number.isFinite(vehicle.length) &&
        vehicle.length > 0 &&
        Number.isFinite(vehicle.width) &&
        vehicle.width > 0
    );
}

function brakingSpeed(vehicle: Vehicle, time: number): number {
    return Math.max(
        0,
        vehicle.speed - vehicle.comfortableBrakingDeceleration * time,
    );
}

function brakingDistance(vehicle: Vehicle, time: number): number {
    const elapsed: number = Math.min(
        time,
        vehicle.speed / vehicle.comfortableBrakingDeceleration,
    );
    return (
        vehicle.speed * elapsed -
        (vehicle.comfortableBrakingDeceleration * elapsed ** 2) / 2
    );
}

function acceleratedSpeed(vehicle: Vehicle, time: number): number {
    return Math.max(
        vehicle.speed,
        Math.min(
            vehicle.desiredSpeed,
            vehicle.speed + vehicle.maximumAcceleration * time,
        ),
    );
}

function acceleratedDistance(vehicle: Vehicle, time: number): number {
    if (
        vehicle.maximumAcceleration === 0 ||
        vehicle.desiredSpeed <= vehicle.speed
    ) {
        return vehicle.speed * time;
    }
    const elapsed: number = Math.min(
        time,
        (vehicle.desiredSpeed - vehicle.speed) / vehicle.maximumAcceleration,
    );
    return (
        vehicle.speed * elapsed +
        (vehicle.maximumAcceleration * elapsed ** 2) / 2 +
        vehicle.desiredSpeed * (time - elapsed)
    );
}

function projectDistance(
    metrics: VehiclePathMetrics,
    point: RoadPoint,
): number | null {
    let bestDistance: number | null = null;
    let bestSquared: number = Number.POSITIVE_INFINITY;
    for (let index = 1; index < metrics.points.length; index += 1) {
        const start = metrics.points[index - 1];
        const end = metrics.points[index];
        const dx: number = end.x - start.x;
        const dz: number = end.z - start.z;
        const lengthSquared: number = dx * dx + dz * dz;
        if (!Number.isFinite(lengthSquared) || lengthSquared <= 0) continue;
        const fraction: number = Math.max(
            0,
            Math.min(
                1,
                ((point.x - start.x) * dx + (point.z - start.z) * dz) /
                    lengthSquared,
            ),
        );
        const squared: number =
            (point.x - start.x - dx * fraction) ** 2 +
            (point.z - start.z - dz * fraction) ** 2;
        if (squared < bestSquared) {
            bestSquared = squared;
            bestDistance =
                metrics.segmentEndDistances[index - 1] +
                Math.sqrt(lengthSquared) * fraction;
        }
    }
    return bestDistance;
}
