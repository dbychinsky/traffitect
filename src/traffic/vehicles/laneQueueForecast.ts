import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import type { VehicleId } from '#/traffic/vehicles/vehicleModel';
import { getPreferredFollowingGap } from '#/traffic/vehicles/vehicleMotionPlanning';
import { getAbsoluteLaneProgress } from '#/traffic/vehicles/vehicleRouteProgress';
import {
    JUNCTION_STOP_FRONT_GAP,
    JUNCTION_STOP_LINE_DISTANCE,
} from '#/traffic/vehicles/vehicleSimulationConstants';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';
import { LARGEST_PASSENGER_CAR_DIMENSIONS } from '#/traffic/vehicles/vehicleTypes';

/** Describes the first vehicle of a lane. */
interface LaneLeader {
    /** It is undefined when the vehicle leaves the network on this lane. */
    readonly nextLaneId: string | undefined;
    readonly position: number;
    readonly space: number;
}

interface LaneQueue {
    /** Free queue space. It is negative when vehicles stand very close. */
    freeSpace: number;
    leader: LaneLeader | null;
}

/** Returns the length of a lane. */
export type GetLaneLength = (laneId: string) => number;

/** Returns whether the lane graph leads from the first lane to the second. */
export type IsLaneReachable = (fromLaneId: string, toLaneId: string) => boolean;

/**
 * Forecasts whether a vehicle would close a ring of full lanes, in which the
 * first vehicle of every lane waits for the next lane and nobody can move again.
 *
 * Lanes are plain queues with a limited length. Such a ring can only appear when
 * a vehicle takes the last place of a lane, so that is the moment to check.
 */
export class LaneQueueForecast {
    private readonly queues: Map<string, LaneQueue> = new Map();

    /**
     * A vehicle inside a junction belongs to its receiving lane. The same holds
     * for an admitted vehicle, which already owns its place there.
     */
    constructor(
        vehicles: Iterable<VehicleRuntime>,
        admittedVehicleIds: ReadonlySet<VehicleId>,
        private readonly getLaneLength: GetLaneLength,
        private readonly isLaneReachable: IsLaneReachable,
    ) {
        for (const runtime of vehicles) {
            const laneIds: readonly string[] = getRemainingLaneIds(runtime);
            const isOnLane: boolean =
                runtime.currentVehicle.path?.kind === 'lane';
            const isAdmitted: boolean =
                isOnLane && admittedVehicleIds.has(runtime.currentVehicle.id);
            const [laneId, nextLaneId] = isAdmitted
                ? laneIds.slice(1)
                : laneIds;
            if (laneId === undefined) {
                continue;
            }

            const queue: LaneQueue = this.getQueue(laneId);
            const position: number =
                isOnLane && !isAdmitted
                    ? getAbsoluteLaneProgress(runtime)
                    : Number.NEGATIVE_INFINITY;
            const space: number = getQueueSpace(runtime);

            queue.freeSpace -= space;
            if (queue.leader === null || position > queue.leader.position) {
                queue.leader = { nextLaneId, position, space };
            }
        }
    }

    /**
     * Returns whether the first vehicle of a lane may enter its next lane
     * without closing a ring of full lanes.
     *
     * The search follows the first vehicle of every full lane. The ring stays
     * open when one of them has room or leaves the network, and also when the
     * entering vehicle itself frees a place in the ring.
     */
    canEnterNextLane(runtime: VehicleRuntime): boolean {
        const [sourceLaneId, targetLaneId, laneAfterTargetId] =
            getRemainingLaneIds(runtime);
        if (targetLaneId === undefined) {
            return true;
        }

        const enteringSpace: number = getQueueSpace(runtime);
        const target: LaneQueue = this.getQueue(targetLaneId);
        if (
            target.freeSpace - enteringSpace >=
            LARGEST_PASSENGER_CAR_DIMENSIONS.length
        ) {
            return true;
        }

        // The last place belongs to the traffic that already circulates there.
        // With several free places a ring moves much faster than with one.
        if (
            target.leader !== null &&
            this.isInRing(targetLaneId) &&
            !this.isLaneReachable(targetLaneId, sourceLaneId)
        ) {
            return false;
        }

        const visitedLaneIds: Set<string> = new Set([targetLaneId]);
        let leader: LaneLeader = target.leader ?? {
            nextLaneId: laneAfterTargetId,
            position: Number.NEGATIVE_INFINITY,
            space: enteringSpace,
        };

        while (leader.nextLaneId !== undefined) {
            const nextLaneId: string = leader.nextLaneId;
            if (nextLaneId === targetLaneId) {
                return false;
            }

            const next: LaneQueue = this.getQueue(nextLaneId);
            if (
                nextLaneId === sourceLaneId ||
                next.leader === null ||
                next.freeSpace >= leader.space ||
                // Another ring ahead is not closed by this vehicle.
                visitedLaneIds.has(nextLaneId)
            ) {
                return true;
            }

            visitedLaneIds.add(nextLaneId);
            leader = next.leader;
        }

        return true;
    }

    private isInRing(laneId: string): boolean {
        return this.isLaneReachable(laneId, laneId);
    }

    private getQueue(laneId: string): LaneQueue {
        let queue: LaneQueue | undefined = this.queues.get(laneId);

        if (queue === undefined) {
            queue = {
                freeSpace:
                    this.getLaneLength(laneId) -
                    JUNCTION_STOP_LINE_DISTANCE -
                    JUNCTION_STOP_FRONT_GAP,
                leader: null,
            };
            this.queues.set(laneId, queue);
        }

        return queue;
    }
}

/**
 * Returns the lanes that a vehicle can reach from the end of a lane.
 *
 * The lane itself belongs to the result only when it is part of a ring.
 */
export function findReachableLaneIds(
    graph: LaneGraph,
    laneId: string,
): ReadonlySet<string> {
    const reachableLaneIds: Set<string> = new Set();
    const pendingLaneIds: string[] = [laneId];

    for (const pendingLaneId of pendingLaneIds) {
        for (const { sourceLaneId, targetLaneId } of graph.connections) {
            if (
                sourceLaneId === pendingLaneId &&
                !reachableLaneIds.has(targetLaneId)
            ) {
                reachableLaneIds.add(targetLaneId);
                pendingLaneIds.push(targetLaneId);
            }
        }
    }

    return reachableLaneIds;
}

function getQueueSpace(runtime: VehicleRuntime): number {
    return (
        runtime.currentVehicle.length +
        getPreferredFollowingGap(runtime.currentVehicle)
    );
}

function getRemainingLaneIds(runtime: VehicleRuntime): readonly string[] {
    return runtime.routePaths
        .slice(runtime.routeStepIndex)
        .filter(({ step }) => step.kind === 'lane')
        .map(({ step }) => step.id);
}
