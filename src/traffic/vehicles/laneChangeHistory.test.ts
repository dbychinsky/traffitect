import { describe, expect, it } from 'vitest';
import { LaneChangeHistory } from '#/traffic/vehicles/laneChangeHistory';

const REQUEST = {
    cause: 'overtaking',
    requestedAtSeconds: 1,
    sourceLaneId: 'right',
    targetLaneId: 'left',
    vehicleId: 'car',
} as const;

describe('LaneChangeHistory', () => {
    it('counts requests and outcomes by cause', () => {
        const history = new LaneChangeHistory();
        history.recordRequest(REQUEST);
        history.recordOutcome('car', 'completed', 4);
        history.recordRequest({ ...REQUEST, cause: 'mandatory-turn' });
        history.recordOutcome('car', 'cancelled', 6, 'route-changed');
        // An outcome without an active maneuver is not a lane change.
        history.recordOutcome('car', 'completed', 7);

        const statistics = history.getStatistics();
        expect(statistics.countsByCause.overtaking).toEqual({
            requested: 1,
            completed: 1,
            cancelled: 0,
        });
        expect(statistics.countsByCause['mandatory-turn']).toEqual({
            requested: 1,
            completed: 0,
            cancelled: 1,
        });
        expect(statistics.records.map((record) => record.reason)).toEqual([
            null,
            'route-changed',
        ]);
    });

    it('continues an active maneuver after a network edit', () => {
        const previous = new LaneChangeHistory();
        previous.recordRequest(REQUEST);
        const history = new LaneChangeHistory();
        history.restoreFrom(previous);
        history.recordOutcome('car', 'completed', 3);

        expect(history.getStatistics().countsByCause.overtaking).toEqual({
            requested: 1,
            completed: 1,
            cancelled: 0,
        });
    });

    it('bounds finished records but keeps cumulative counts', () => {
        const history = new LaneChangeHistory();
        for (let index = 0; index < 250; index += 1) {
            history.recordRequest(REQUEST);
            history.recordOutcome('car', 'completed', index);
        }

        const statistics = history.getStatistics();
        expect(statistics.records).toHaveLength(200);
        expect(statistics.countsByCause.overtaking.completed).toBe(250);
    });
});
