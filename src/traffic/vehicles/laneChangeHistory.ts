import type { VehicleId } from '#/traffic/vehicles/vehicleModel';

/**
 * Identifies the behavior that requested a lane change.
 */
export type LaneChangeCause =
    | 'manual'
    | 'mandatory-turn'
    | 'overtaking'
    | 'overtaking-return'
    | 'traffic-distribution';

/**
 * Describes one accepted lane change from its request to its outcome.
 */
export interface LaneChangeRecord {
    readonly vehicleId: VehicleId;
    readonly cause: LaneChangeCause;
    readonly sourceLaneId: string;
    readonly targetLaneId: string;
    readonly requestedAtSeconds: number;
    readonly finishedAtSeconds: number | null;
    readonly outcome: 'active' | 'cancelled' | 'completed';
    /** Explains a cancellation. */
    readonly reason: string | null;
}

/**
 * Counts accepted lane changes of one cause by outcome.
 */
export interface LaneChangeCounts {
    readonly requested: number;
    readonly completed: number;
    readonly cancelled: number;
}

/**
 * Summarizes the lane changes of a simulation.
 */
export interface LaneChangeStatistics {
    readonly countsByCause: Readonly<Record<LaneChangeCause, LaneChangeCounts>>;
    /** The latest finished lane changes and every active one. */
    readonly records: readonly LaneChangeRecord[];
}

const LANE_CHANGE_CAUSES: readonly LaneChangeCause[] = [
    'manual',
    'mandatory-turn',
    'overtaking',
    'overtaking-return',
    'traffic-distribution',
];
const MAXIMUM_FINISHED_RECORDS: number = 200;

/**
 * Records lane-change outcomes for diagnostics.
 *
 * It never influences driver decisions. Counts are cumulative, while the
 * detailed records of finished maneuvers are bounded.
 */
export class LaneChangeHistory {
    private readonly activeByVehicleId: Map<VehicleId, LaneChangeRecord> =
        new Map();
    private readonly counts: Map<LaneChangeCause, LaneChangeCounts> = new Map();
    private finished: LaneChangeRecord[] = [];

    /**
     * Starts the record of an accepted lane change.
     */
    recordRequest(
        request: Pick<
            LaneChangeRecord,
            | 'cause'
            | 'requestedAtSeconds'
            | 'sourceLaneId'
            | 'targetLaneId'
            | 'vehicleId'
        >,
    ): void {
        this.activeByVehicleId.set(request.vehicleId, {
            ...request,
            finishedAtSeconds: null,
            outcome: 'active',
            reason: null,
        });
        this.increment(request.cause, 'requested');
    }

    /**
     * Closes the active record of a vehicle. It has no effect without one.
     */
    recordOutcome(
        vehicleId: VehicleId,
        outcome: 'cancelled' | 'completed',
        finishedAtSeconds: number,
        reason: string | null = null,
    ): void {
        const active: LaneChangeRecord | undefined =
            this.activeByVehicleId.get(vehicleId);
        if (active === undefined) {
            return;
        }

        this.activeByVehicleId.delete(vehicleId);
        this.finished.push({ ...active, finishedAtSeconds, outcome, reason });
        if (this.finished.length > MAXIMUM_FINISHED_RECORDS) {
            this.finished.shift();
        }
        this.increment(active.cause, outcome);
    }

    /**
     * Returns detached counts and records.
     */
    getStatistics(): LaneChangeStatistics {
        const getCounts = (cause: LaneChangeCause): LaneChangeCounts => ({
            ...this.getCounts(cause),
        });

        return {
            countsByCause: {
                manual: getCounts('manual'),
                'mandatory-turn': getCounts('mandatory-turn'),
                overtaking: getCounts('overtaking'),
                'overtaking-return': getCounts('overtaking-return'),
                'traffic-distribution': getCounts('traffic-distribution'),
            },
            records: [...this.finished, ...this.activeByVehicleId.values()].map(
                (record) => ({ ...record }),
            ),
        };
    }

    /**
     * Continues the history of a simulation that a network edit replaced.
     */
    restoreFrom(previous: LaneChangeHistory): void {
        this.clear();
        for (const [vehicleId, record] of previous.activeByVehicleId) {
            this.activeByVehicleId.set(vehicleId, record);
        }
        for (const cause of LANE_CHANGE_CAUSES) {
            this.counts.set(cause, previous.getCounts(cause));
        }
        this.finished = [...previous.finished];
    }

    /**
     * Removes every record and count.
     */
    clear(): void {
        this.activeByVehicleId.clear();
        this.counts.clear();
        this.finished = [];
    }

    private getCounts(cause: LaneChangeCause): LaneChangeCounts {
        return (
            this.counts.get(cause) ?? {
                requested: 0,
                completed: 0,
                cancelled: 0,
            }
        );
    }

    private increment(
        cause: LaneChangeCause,
        field: keyof LaneChangeCounts,
    ): void {
        const counts: LaneChangeCounts = this.getCounts(cause);
        this.counts.set(cause, { ...counts, [field]: counts[field] + 1 });
    }
}
