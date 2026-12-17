import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import type { VehicleId } from '#/traffic/vehicles/vehicleModel';
import {
    resolveVehicleLaneOccupancy,
    type VehicleLaneOccupancy,
} from '#/traffic/vehicles/vehicleLaneOccupancy';
import {
    getPreferredFollowingGap,
    limitVehicleStepToDistance,
} from '#/traffic/vehicles/vehicleMotionPlanning';
import type {
    VehicleRuntime,
    VehicleStepPlan,
} from '#/traffic/vehicles/vehicleSimulationRuntime';

interface LaneOccupant {
    readonly runtime: VehicleRuntime;
    readonly occupancy: VehicleLaneOccupancy;
    readonly sweptStartDistance: number;
}

/**
 * Holds one pre-step snapshot for lane-change-aware following.
 */
export interface LaneChangeFollowingContext {
    readonly graph: LaneGraph;
    readonly occupantsByLane: ReadonlyMap<string, readonly LaneOccupant[]>;
    readonly occupanciesByVehicle: ReadonlyMap<
        VehicleId,
        readonly VehicleLaneOccupancy[]
    >;
    readonly blockedLaneIds: ReadonlySet<string>;
    readonly invalidVehicleIds: ReadonlySet<VehicleId>;
}

/**
 * Builds a snapshot only while at least one lane change is executing.
 *
 * Invalid occupancy blocks affected lanes rather than treating them as empty.
 */
export function createLaneChangeFollowingContext(
    graph: LaneGraph,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    fixedStepSeconds: number,
): LaneChangeFollowingContext | null {
    const involvedLanes: Set<string> = new Set();
    for (const runtime of vehicles.values()) {
        if (runtime.laneChange?.phase === 'executing') {
            involvedLanes.add(runtime.laneChange.sourceLaneId);
            involvedLanes.add(runtime.laneChange.targetLaneId);
        }
    }
    if (involvedLanes.size === 0) return null;

    const occupantsByLane: Map<string, LaneOccupant[]> = new Map();
    const occupanciesByVehicle: Map<
        VehicleId,
        readonly VehicleLaneOccupancy[]
    > = new Map();
    const blockedLaneIds: Set<string> = new Set();
    const invalidVehicleIds: Set<VehicleId> = new Set();
    const ordered = [...vehicles.values()].sort((first, second) =>
        first.currentVehicle.id.localeCompare(second.currentVehicle.id),
    );
    for (const runtime of ordered) {
        appendOccupancy(
            graph,
            runtime,
            fixedStepSeconds,
            involvedLanes,
            occupantsByLane,
            occupanciesByVehicle,
            blockedLaneIds,
            invalidVehicleIds,
        );
    }
    return {
        graph,
        occupantsByLane,
        occupanciesByVehicle,
        blockedLaneIds,
        invalidVehicleIds,
    };
}

/**
 * Calculates a conservative speed limit from all relevant lane occupancies.
 */
export function getLaneChangeFollowingTargetSpeed(
    runtime: VehicleRuntime,
    context: LaneChangeFollowingContext,
): number {
    const constraints = findConstraints(runtime, context);
    if (constraints === null) return 0;
    let target: number = runtime.currentVehicle.desiredSpeed;
    for (const constraint of constraints) {
        const remainingGap: number = Math.max(
            constraint.leaderStart -
                constraint.followerEnd -
                getPreferredFollowingGap(runtime.currentVehicle),
            0,
        );
        target = Math.min(
            target,
            Math.sqrt(
                2 *
                    runtime.currentVehicle.comfortableBrakingDeceleration *
                    remainingGap,
            ),
        );
    }
    return target;
}

/**
 * Limits a physical step against stationary pre-step lane occupancies.
 *
 * A circumscribed swept bound avoids treating trajectory length as a lane
 * displacement and deliberately does not rely on the leader moving.
 */
export function limitLaneChangeFollowingStep(
    runtime: VehicleRuntime,
    plan: VehicleStepPlan,
    context: LaneChangeFollowingContext,
    fixedStepSeconds: number,
): VehicleStepPlan {
    const constraints = findConstraints(runtime, context);
    if (constraints === null) return { nextSpeed: 0, travelDistance: 0 };
    if (constraints.length === 0 || plan.travelDistance <= 0) return plan;
    if (isSweptBoundSafe(runtime, plan.travelDistance, constraints, context)) {
        return plan;
    }
    let safe: number = 0;
    let unsafe: number = plan.travelDistance;
    if (isSweptBoundSafe(runtime, 0, constraints, context)) {
        for (let iteration = 0; iteration < 16; iteration += 1) {
            const distance: number = (safe + unsafe) / 2;
            if (isSweptBoundSafe(runtime, distance, constraints, context)) {
                safe = distance;
            } else {
                unsafe = distance;
            }
        }
    }
    return limitVehicleStepToDistance(
        runtime.currentVehicle,
        plan.travelDistance,
        plan.nextSpeed,
        safe,
        fixedStepSeconds,
    );
}

interface FollowingConstraint {
    readonly laneId: string;
    readonly followerEnd: number;
    readonly leaderStart: number;
}

function appendOccupancy(
    graph: LaneGraph,
    runtime: VehicleRuntime,
    fixedStepSeconds: number,
    involvedLanes: ReadonlySet<string>,
    occupantsByLane: Map<string, LaneOccupant[]>,
    occupanciesByVehicle: Map<VehicleId, readonly VehicleLaneOccupancy[]>,
    blockedLaneIds: Set<string>,
    invalidVehicleIds: Set<VehicleId>,
): void {
    const vehicle = runtime.currentVehicle;
    if (
        vehicle.movementState === 'completed' ||
        vehicle.movementState === 'unavailable'
    )
        return;
    const laneIds: readonly string[] =
        runtime.laneChange?.phase === 'executing'
            ? [runtime.laneChange.sourceLaneId, runtime.laneChange.targetLaneId]
            : vehicle.path?.kind === 'lane'
              ? [vehicle.path.id]
              : [];
    if (!laneIds.some((laneId) => involvedLanes.has(laneId))) return;
    const result = resolveVehicleLaneOccupancy(graph, runtime);
    const hasValidMotionBounds: boolean =
        Number.isFinite(fixedStepSeconds) &&
        fixedStepSeconds > 0 &&
        Number.isFinite(vehicle.speed) &&
        vehicle.speed >= 0 &&
        Number.isFinite(vehicle.desiredSpeed) &&
        vehicle.desiredSpeed >= 0 &&
        Number.isFinite(vehicle.maximumAcceleration) &&
        vehicle.maximumAcceleration >= 0 &&
        Number.isFinite(vehicle.comfortableBrakingDeceleration) &&
        vehicle.comfortableBrakingDeceleration > 0 &&
        Number.isFinite(vehicle.minimumFollowingGap) &&
        vehicle.minimumFollowingGap >= 0;
    const maximumTravel: number = !hasValidMotionBounds
        ? Number.NaN
        : vehicle.movementState === 'running'
          ? vehicle.speed * fixedStepSeconds +
            (vehicle.maximumAcceleration * fixedStepSeconds ** 2) / 2
          : 0;
    const swept = resolveSweptOccupancy(graph, runtime, maximumTravel);
    if (!result.success || swept === null) {
        invalidVehicleIds.add(vehicle.id);
        for (const laneId of laneIds) {
            if (involvedLanes.has(laneId)) blockedLaneIds.add(laneId);
        }
        return;
    }
    occupanciesByVehicle.set(vehicle.id, result.occupancies);
    for (const occupancy of result.occupancies) {
        if (!involvedLanes.has(occupancy.laneId)) continue;
        const sweptOccupancy = swept.find(
            (item) => item.laneId === occupancy.laneId,
        );
        if (sweptOccupancy === undefined) {
            invalidVehicleIds.add(vehicle.id);
            for (const laneId of laneIds) {
                if (involvedLanes.has(laneId)) blockedLaneIds.add(laneId);
            }
            return;
        }
        const occupants = occupantsByLane.get(occupancy.laneId) ?? [];
        occupants.push({
            runtime,
            occupancy,
            sweptStartDistance: sweptOccupancy.startDistance,
        });
        occupantsByLane.set(occupancy.laneId, occupants);
    }
}

function findConstraints(
    follower: VehicleRuntime,
    context: LaneChangeFollowingContext,
): readonly FollowingConstraint[] | null {
    const followerId: VehicleId = follower.currentVehicle.id;
    if (context.invalidVehicleIds.has(followerId)) return null;
    const followerOccupancies =
        context.occupanciesByVehicle.get(followerId) ?? [];
    if (
        followerOccupancies.some((item) =>
            context.blockedLaneIds.has(item.laneId),
        )
    ) {
        return null;
    }
    const constraints: FollowingConstraint[] = [];
    for (const occupancy of followerOccupancies) {
        for (const candidate of context.occupantsByLane.get(occupancy.laneId) ??
            []) {
            if (
                candidate.runtime.currentVehicle.id === followerId ||
                (follower.laneChange?.phase !== 'executing' &&
                    candidate.runtime.laneChange?.phase !== 'executing') ||
                candidate.occupancy.centerDistance < occupancy.centerDistance
            )
                continue;
            constraints.push({
                laneId: occupancy.laneId,
                followerEnd: occupancy.endDistance,
                leaderStart: candidate.sweptStartDistance,
            });
        }
    }
    return constraints;
}

function isSweptBoundSafe(
    runtime: VehicleRuntime,
    travelDistance: number,
    constraints: readonly FollowingConstraint[],
    context: LaneChangeFollowingContext,
): boolean {
    const vehicle = runtime.currentVehicle;
    const occupancies = resolveSweptOccupancy(
        context.graph,
        runtime,
        travelDistance,
    );
    if (occupancies === null) return false;
    const preferredGap: number = getPreferredFollowingGap(vehicle);
    return constraints.every((constraint) => {
        const occupancy = occupancies.find(
            (item) => item.laneId === constraint.laneId,
        );
        return (
            occupancy !== undefined &&
            occupancy.endDistance + preferredGap <= constraint.leaderStart
        );
    });
}

function resolveSweptOccupancy(
    graph: LaneGraph,
    runtime: VehicleRuntime,
    travelDistance: number,
): readonly VehicleLaneOccupancy[] | null {
    const vehicle = runtime.currentVehicle;
    const radius: number =
        Math.hypot(vehicle.length, vehicle.width) / 2 + travelDistance;
    if (
        !Number.isFinite(travelDistance) ||
        travelDistance < 0 ||
        !Number.isFinite(radius) ||
        radius <= 0
    )
        return null;
    const result = resolveVehicleLaneOccupancy(graph, {
        ...runtime,
        currentVehicle: {
            ...vehicle,
            headingRadians: 0,
            length: radius * 2,
            width: radius * 2,
        },
    });
    return result.success ? result.occupancies : null;
}
