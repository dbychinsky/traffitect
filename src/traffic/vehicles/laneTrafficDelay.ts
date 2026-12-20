import type { RoadPoint } from '#/roads/model';
import { distanceToPathPoint } from '#/roads/markings/roadMarkingResolution';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';
import { getAbsoluteLaneProgress } from '#/traffic/vehicles/vehicleRouteProgress';

/**
 * Estimates delay caused by slower vehicles in one directed lane.
 */
export interface LaneTrafficDelayRequest {
    readonly laneCenterline: readonly RoadPoint[];
    readonly laneId: string;
    readonly subject: VehicleRuntime;
    readonly vehicles: Iterable<VehicleRuntime>;
    readonly lookaheadDistance: number;
}

const MINIMUM_SPEED_FOR_DELAY_ESTIMATE: number = 0.25;
const MAXIMUM_DELAY_PER_VEHICLE_SECONDS: number = 30;
const NEARBY_FOLLOWER_WEIGHT: number = 0.2;

/**
 * Estimates queueing delay over a bounded lane window in simulation seconds.
 *
 * Slower leaders contribute more when they are closer. Nearby followers add a
 * smaller density penalty, while lane-change admission remains authoritative
 * for maneuver safety.
 */
export function estimateLaneTrafficDelaySeconds(
    request: LaneTrafficDelayRequest,
): number {
    const desiredSpeed: number = request.subject.currentVehicle.desiredSpeed;
    if (
        desiredSpeed <= 0 ||
        request.lookaheadDistance <= 0 ||
        request.subject.currentVehicle.path?.kind !== 'lane'
    ) {
        return 0;
    }

    const subjectProgress: number | null = getSubjectProgressOnLane(request);
    if (subjectProgress === null) return 0;
    let estimatedDelaySeconds: number = 0;
    for (const candidate of request.vehicles) {
        if (
            candidate.currentVehicle.id ===
                request.subject.currentVehicle.id ||
            candidate.currentVehicle.path?.kind !== 'lane' ||
            candidate.currentVehicle.path.id !== request.laneId
        ) {
            continue;
        }
        const progressDifference: number =
            getAbsoluteLaneProgress(candidate) - subjectProgress;
        if (progressDifference < -request.lookaheadDistance / 2) continue;
        const distanceAhead: number = Math.max(0, progressDifference);
        if (distanceAhead >= request.lookaheadDistance) continue;

        const speedDeficitRatio: number = Math.max(
            0,
            (desiredSpeed - candidate.currentVehicle.speed) / desiredSpeed,
        );
        const distanceWeight: number =
            (request.lookaheadDistance - distanceAhead) /
            request.lookaheadDistance;
        const directionWeight: number =
            progressDifference < 0 ? NEARBY_FOLLOWER_WEIGHT : 1;
        const effectiveSpeed: number = Math.max(
            candidate.currentVehicle.speed,
            MINIMUM_SPEED_FOR_DELAY_ESTIMATE,
        );
        estimatedDelaySeconds += Math.min(
            MAXIMUM_DELAY_PER_VEHICLE_SECONDS,
            speedDeficitRatio *
                (request.lookaheadDistance / effectiveSpeed) *
                distanceWeight *
                directionWeight,
        );
    }
    return estimatedDelaySeconds;
}

function getSubjectProgressOnLane(
    request: LaneTrafficDelayRequest,
): number | null {
    const subjectPath = request.subject.currentVehicle.path;
    if (subjectPath?.kind !== 'lane') return null;
    if (subjectPath.id === request.laneId) {
        return getAbsoluteLaneProgress(request.subject);
    }
    const subjectPosition = request.subject.currentVehicle.position;
    return subjectPosition === null
        ? null
        : distanceToPathPoint(request.laneCenterline, subjectPosition);
}

/**
 * Describes one permitted movement and junction in route order.
 */
export interface RouteMovement {
    readonly movement: 'left' | 'straight' | 'right';
    readonly nodeId: string;
}

/**
 * Reports whether an alternative lane preserves every planned turn movement.
 */
export function preservesRouteMovements(
    currentMovements: readonly RouteMovement[],
    candidateMovements: readonly RouteMovement[],
): boolean {
    return (
        currentMovements.length === candidateMovements.length &&
        currentMovements.every(
            (current, index) =>
                current.nodeId === candidateMovements[index]?.nodeId &&
                current.movement === candidateMovements[index]?.movement,
        )
    );
}
