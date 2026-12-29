import type { Vehicle, VehicleId } from '#/traffic/vehicles/vehicleModel';
import {
    createVehicleOnPath,
    resolveLaneChangeAdvance,
    type PhysicalStepPlanResolution,
    type VehicleRuntime,
    type VehicleStepPlan,
} from '#/traffic/vehicles/vehicleSimulationRuntime';
import { DISTANCE_EPSILON } from '#/traffic/vehicles/vehicleSimulationConstants';
import {
    createVehicleFootprint,
    isVehicleMotionOverlapping,
    type VehicleFootprint,
} from '#/traffic/vehicles/vehicleFootprint';
import { limitVehicleStepToDistance } from '#/traffic/vehicles/vehicleMotionPlanning';
import type { VehicleRoutePath } from '#/traffic/vehicles/routePaths';
import { sampleVehiclePath } from '#/traffic/vehicles/vehiclePath';

/** Covers small gaps between the paths of a route. */
const MEETING_MARGIN: number = 1;

/**
 * Resolves one vehicle's step against already resolved physical motions.
 */
export function findSafePhysicalStepPlan(
    runtime: VehicleRuntime,
    originalPlan: VehicleStepPlan,
    orderedRuntimes: readonly VehicleRuntime[],
    resolvedPlans: ReadonlyMap<VehicleId, VehicleStepPlan>,
    fixedStepSeconds: number,
): PhysicalStepPlanResolution {
    const blockerIds: Set<VehicleId> = new Set();

    if (originalPlan.travelDistance <= DISTANCE_EPSILON) {
        return { blockerIds, plan: originalPlan };
    }

    // Sampling a motion is expensive, so distant vehicles are left out first.
    const nearbyRuntimes: readonly VehicleRuntime[] = orderedRuntimes.filter(
        (other) =>
            other.currentVehicle.id !== runtime.currentVehicle.id &&
            canVehiclesMeet(
                runtime.currentVehicle,
                originalPlan.travelDistance,
                other.currentVehicle,
                resolvedPlans.get(other.currentVehicle.id)?.travelDistance ?? 0,
            ),
    );

    // Other vehicles keep their resolved step while this one is shortened, so
    // their motion is sampled at most once.
    const otherMotions: Map<VehicleId, readonly VehicleFootprint[]> = new Map();
    const getOtherMotion = (
        otherRuntime: VehicleRuntime,
    ): readonly VehicleFootprint[] => {
        const otherId: VehicleId = otherRuntime.currentVehicle.id;
        const cachedMotion: readonly VehicleFootprint[] | undefined =
            otherMotions.get(otherId);
        if (cachedMotion !== undefined) {
            return cachedMotion;
        }

        const otherPlan: VehicleStepPlan =
            resolvedPlans.get(otherId) ?? createStationaryStepPlan();
        const motion: readonly VehicleFootprint[] = createVehicleMotionSamples(
            otherRuntime,
            otherPlan.travelDistance,
            otherPlan.nextSpeed,
        );
        otherMotions.set(otherId, motion);
        return motion;
    };

    const hasCollision: (travelDistance: number) => boolean = (
        travelDistance: number,
    ): boolean => {
        const candidateMotion: readonly VehicleFootprint[] =
            createVehicleMotionSamples(
                runtime,
                travelDistance,
                originalPlan.nextSpeed,
            );

        for (const otherRuntime of nearbyRuntimes) {
            if (
                isVehicleMotionOverlapping(
                    candidateMotion,
                    getOtherMotion(otherRuntime),
                )
            ) {
                blockerIds.add(otherRuntime.currentVehicle.id);
                return true;
            }
        }

        return false;
    };

    if (!hasCollision(originalPlan.travelDistance)) {
        return { blockerIds, plan: originalPlan };
    }

    if (hasCollision(0)) {
        return { blockerIds, plan: createStationaryStepPlan() };
    }

    let safeDistance: number = 0;
    let unsafeDistance: number = originalPlan.travelDistance;

    for (let iteration: number = 0; iteration < 16; iteration += 1) {
        const candidateDistance: number = (safeDistance + unsafeDistance) / 2;

        if (hasCollision(candidateDistance)) {
            unsafeDistance = candidateDistance;
        } else {
            safeDistance = candidateDistance;
        }
    }

    return {
        blockerIds,
        plan: limitVehicleStepToDistance(
            runtime.currentVehicle,
            originalPlan.travelDistance,
            originalPlan.nextSpeed,
            safeDistance,
            fixedStepSeconds,
        ),
    };
}

/**
 * Rejects vehicles that are too far apart to touch during one step.
 */
function canVehiclesMeet(
    first: Vehicle,
    firstDistance: number,
    second: Vehicle,
    secondDistance: number,
): boolean {
    if (first.position === null || second.position === null) {
        return true;
    }

    const reach: number =
        firstDistance +
        secondDistance +
        (first.length + first.width + second.length + second.width) / 2 +
        MEETING_MARGIN;
    const x: number = first.position.x - second.position.x;
    const z: number = first.position.z - second.position.z;

    return x * x + z * z <= reach * reach;
}

function createVehicleMotionSamples(
    runtime: VehicleRuntime,
    travelDistance: number,
    nextSpeed: number,
): readonly VehicleFootprint[] {
    const sampleCount: number = Math.max(
        1,
        Math.ceil(
            travelDistance /
                Math.max(runtime.currentVehicle.length * 0.2, 0.05),
        ),
    );
    const footprints: VehicleFootprint[] = [];

    for (let index: number = 0; index <= sampleCount; index += 1) {
        const vehicle: Vehicle = previewVehicleAfterDistance(
            runtime,
            (travelDistance * index) / sampleCount,
            nextSpeed,
        );
        const footprint: VehicleFootprint | null =
            createVehicleFootprint(vehicle);

        if (footprint !== null) {
            footprints.push(footprint);
        }
    }

    return footprints;
}

/**
 * Predicts the vehicle state after a planned travel distance.
 *
 * Executing lane changes follow their lateral trajectory. Every other vehicle,
 * including one that is still signaling, follows its route.
 */
export function previewVehicleAfterDistance(
    runtime: VehicleRuntime,
    distance: number,
    nextSpeed: number,
): Vehicle {
    const maneuver = runtime.laneChange;
    if (maneuver?.phase === 'executing') {
        const advance = resolveLaneChangeAdvance(maneuver, distance);
        if (!advance.completes) {
            const progress: number = maneuver.progress + distance;
            const sample = sampleVehiclePath(maneuver.metrics, progress);
            return {
                ...runtime.currentVehicle,
                position: sample.position,
                headingRadians: sample.headingRadians,
                progress:
                    maneuver.sourceStartProgress +
                    (maneuver.sourceDistance * progress) /
                        maneuver.metrics.length,
                speed: nextSpeed,
            };
        }
        const targetPath: VehicleRoutePath | undefined =
            maneuver.continuationPaths[0];
        if (targetPath === undefined) {
            return completeVehicle(runtime.currentVehicle);
        }
        const targetVehicle: Vehicle = createVehicleOnPath(
            runtime.currentVehicle.id,
            targetPath,
            0,
            'running',
            nextSpeed,
            runtime.dynamics,
            runtime.currentVehicle.vehicleTypeId,
        );
        return previewVehicleAfterDistance(
            {
                ...runtime,
                currentVehicle: targetVehicle,
                laneChange: null,
                routePaths: maneuver.continuationPaths,
                routeStepIndex: 0,
            },
            advance.continuationDistance,
            nextSpeed,
        );
    }
    let remainingDistance: number = distance;
    let pathIndex: number = runtime.routeStepIndex;
    let nextVehicle: Vehicle = runtime.currentVehicle;

    while (remainingDistance > DISTANCE_EPSILON) {
        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[pathIndex];

        if (currentPath === undefined) {
            return completeVehicle(nextVehicle);
        }

        const distanceToPathEnd: number = Math.max(
            currentPath.metrics.length - nextVehicle.progress,
            0,
        );

        if (distanceToPathEnd <= DISTANCE_EPSILON) {
            pathIndex += 1;
            const nextPath: VehicleRoutePath | undefined =
                runtime.routePaths[pathIndex];

            if (nextPath === undefined) {
                return completeVehicle(nextVehicle);
            }

            nextVehicle = createVehicleOnPath(
                nextVehicle.id,
                nextPath,
                0,
                'running',
                nextSpeed,
                runtime.dynamics,
                nextVehicle.vehicleTypeId,
            );
            continue;
        }

        const travelledDistance: number = Math.min(
            remainingDistance,
            distanceToPathEnd,
        );
        nextVehicle = createVehicleOnPath(
            nextVehicle.id,
            currentPath,
            nextVehicle.progress + travelledDistance,
            'running',
            nextSpeed,
            runtime.dynamics,
            nextVehicle.vehicleTypeId,
        );
        remainingDistance -= travelledDistance;
    }

    return updateVehicleSpeed(nextVehicle, nextSpeed);
}

function createStationaryStepPlan(): VehicleStepPlan {
    return { nextSpeed: 0, travelDistance: 0 };
}

/**
 * Provides deterministic ordering for physical collision resolution.
 */
export function compareVehicleRuntimes(
    first: VehicleRuntime,
    second: VehicleRuntime,
): number {
    return first.currentVehicle.id.localeCompare(second.currentVehicle.id);
}

/**
 * Marks a vehicle as completed without changing its route position.
 */
export function completeVehicle(vehicle: Vehicle): Vehicle {
    return Object.freeze({
        ...vehicle,
        movementState: 'completed',
        speed: 0,
    });
}

/**
 * Returns an immutable vehicle state with a non-negative speed.
 */
export function updateVehicleSpeed(vehicle: Vehicle, speed: number): Vehicle {
    return Object.freeze({ ...vehicle, speed: Math.max(speed, 0) });
}
