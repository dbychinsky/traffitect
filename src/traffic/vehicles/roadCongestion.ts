import type { Lane, LaneGraph, LaneId } from '#/traffic/lanes/laneGraph';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';

/** Time between two looks at the traffic, in simulated seconds. */
const UPDATE_INTERVAL_SECONDS: number = 1;
/** A short stop at a red light changes the estimate only a little. */
const SMOOTHING_SECONDS: number = 10;
/** Time that one standing vehicle needs to leave a queue. */
const QUEUED_VEHICLE_SECONDS: number = 2.5;
const TIME_EPSILON: number = 0.000001;

/** Contains what the estimate reads from a vehicle. */
export type CongestionVehicle = Pick<
    Vehicle,
    'movementState' | 'path' | 'speed'
>;

/** Contains the lanes of one road that lead in the same direction. */
interface RoadDirection {
    readonly laneCount: number;
    readonly speedLimit: number;
    delaySeconds: number;
}

/**
 * Estimates how long the current traffic delays a driver on every road.
 *
 * A standing vehicle adds the time that it needs to leave the queue, and a slow
 * vehicle adds a part of it. The lanes of one direction share their queue, so a
 * wider road has a shorter delay.
 */
export class RoadCongestion {
    private readonly directionsById: Map<string, RoadDirection> = new Map();
    private readonly directionIdsByLaneId: Map<LaneId, string> = new Map();
    private elapsedSeconds: number = 0;

    constructor(graph: LaneGraph) {
        for (const lane of graph.lanes) {
            const id: string = getDirectionId(lane);
            const direction: RoadDirection | undefined =
                this.directionsById.get(id);

            this.directionIdsByLaneId.set(lane.id, id);
            this.directionsById.set(id, {
                delaySeconds: 0,
                laneCount: (direction?.laneCount ?? 0) + 1,
                speedLimit: lane.speedLimit,
            });
        }
    }

    /**
     * Follows the vehicles for one simulation step.
     */
    advance(vehicles: Iterable<CongestionVehicle>, stepSeconds: number): void {
        this.elapsedSeconds += stepSeconds;
        if (this.elapsedSeconds + TIME_EPSILON < UPDATE_INTERVAL_SECONDS) {
            return;
        }

        const share: number = Math.min(
            1,
            this.elapsedSeconds / SMOOTHING_SECONDS,
        );
        this.elapsedSeconds = 0;

        const queueSecondsById: Map<string, number> = new Map();
        for (const { movementState, path, speed } of vehicles) {
            if (movementState !== 'running' || path?.kind !== 'lane') continue;

            const id: string | undefined = this.directionIdsByLaneId.get(
                path.id,
            );
            const direction: RoadDirection | undefined =
                id === undefined ? undefined : this.directionsById.get(id);
            if (id === undefined || direction === undefined) continue;

            const slowness: number = Math.max(
                0,
                1 - speed / direction.speedLimit,
            );
            queueSecondsById.set(
                id,
                (queueSecondsById.get(id) ?? 0) +
                    (slowness * QUEUED_VEHICLE_SECONDS) / direction.laneCount,
            );
        }
        for (const [id, direction] of this.directionsById) {
            direction.delaySeconds +=
                ((queueSecondsById.get(id) ?? 0) - direction.delaySeconds) *
                share;
        }
    }

    /**
     * Returns the time that the traffic adds to a drive along a lane.
     */
    getLaneDelaySeconds(laneId: LaneId): number {
        const id: string | undefined = this.directionIdsByLaneId.get(laneId);

        return id === undefined
            ? 0
            : (this.directionsById.get(id)?.delaySeconds ?? 0);
    }

    /**
     * Keeps the estimates of the roads that exist after an edit.
     */
    restoreFrom(previous: RoadCongestion): void {
        this.elapsedSeconds = previous.elapsedSeconds;
        for (const [id, direction] of this.directionsById) {
            direction.delaySeconds =
                previous.directionsById.get(id)?.delaySeconds ?? 0;
        }
    }

    /**
     * Forgets all traffic.
     */
    reset(): void {
        this.elapsedSeconds = 0;
        for (const direction of this.directionsById.values()) {
            direction.delaySeconds = 0;
        }
    }
}

function getDirectionId({ direction, segmentId }: Lane): string {
    return `${segmentId}:${direction}`;
}
