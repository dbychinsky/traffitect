import { describe, expect, it } from 'vitest';
import {
    collectLaneChangeReservations,
    findLaneChangeReservationConflict,
} from '#/traffic/vehicles/laneChangeReservations';
import type { LaneChangeReservationSource } from '#/traffic/vehicles/laneChangeReservations';

describe('lane change reservations', () => {
    it('derives ordered reservations from active maneuvers only', () => {
        const reservations = collectLaneChangeReservations([
            runtime('b', 'lane-2', 'lane-3', 'executing'),
            runtime('idle', null, null),
            runtime('a', 'lane-0', 'lane-1', 'signaling'),
        ]);
        expect(reservations).toEqual([
            {
                vehicleId: 'a',
                laneIds: ['lane-0', 'lane-1'],
                phase: 'signaling',
            },
            {
                vehicleId: 'b',
                laneIds: ['lane-2', 'lane-3'],
                phase: 'executing',
            },
        ]);
    });

    it('is independent of insertion order', () => {
        const first = [
            runtime('a', 'lane-0', 'lane-1', 'signaling'),
            runtime('b', 'lane-2', 'lane-3', 'executing'),
        ];
        expect(collectLaneChangeReservations(first)).toEqual(
            collectLaneChangeReservations([...first].reverse()),
        );
    });

    it('finds conflicts on either lane and ignores the requester', () => {
        const reservations = collectLaneChangeReservations([
            runtime('a', 'lane-0', 'lane-1', 'executing'),
        ]);
        expect(
            findLaneChangeReservationConflict(reservations, 'b', [
                'lane-1',
                'lane-2',
            ])?.vehicleId,
        ).toBe('a');
        expect(
            findLaneChangeReservationConflict(reservations, 'b', [
                'lane-3',
                'lane-0',
            ])?.vehicleId,
        ).toBe('a');
        expect(
            findLaneChangeReservationConflict(reservations, 'b', [
                'lane-2',
                'lane-3',
            ]),
        ).toBeNull();
        expect(
            findLaneChangeReservationConflict(reservations, 'a', [
                'lane-0',
                'lane-1',
            ]),
        ).toBeNull();
        expect(
            findLaneChangeReservationConflict(reservations, 'b', []),
        ).toBeNull();
    });
});

function runtime(
    id: string,
    sourceLaneId: string | null,
    targetLaneId: string | null,
    phase: 'signaling' | 'executing' = 'signaling',
): LaneChangeReservationSource {
    return {
        currentVehicle: { id },
        laneChange:
            sourceLaneId === null || targetLaneId === null
                ? null
                : { sourceLaneId, targetLaneId, phase },
    };
}
