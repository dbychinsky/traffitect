import { describe, expect, it } from 'vitest';
import {
    createLaneChangeFixture,
    requestFixtureLaneChange,
    resetLaneChangeFixture,
    type LaneChangeFixture,
} from '#/scene/dev/laneChangeFixture';
import {
    removeLaneChangeTrajectory,
    synchronizeLaneChangeTrajectories,
    type LaneChangeTrajectories,
} from '#/scene/dev/laneChangeTrajectories';

describe('lane change trajectory visualization', () => {
    it('replaces both signaling trajectories with independently rebuilt geometry', () => {
        const fixture = createLaneChangeFixture('straight', 'simultaneous');
        request(fixture, 'A');
        request(fixture, 'B');
        const initial = synchronizeLaneChangeTrajectories({}, fixture);
        expect(initial.A).toBeDefined();
        expect(initial.B).toBeDefined();
        expect(synchronizeLaneChangeTrajectories(initial, fixture)).toBe(
            initial,
        );

        fixture.simulation.resume();
        advanceUntil(fixture, () =>
            ['A', 'B'].every(
                (id) =>
                    fixture.simulation.getLaneChange(id)?.phase === 'executing',
            ),
        );
        const updated = synchronizeLaneChangeTrajectories(initial, fixture);
        for (const id of ['A', 'B']) {
            expect(updated[id]).toEqual(
                fixture.simulation.getLaneChange(id)?.metrics.points,
            );
            expect(updated[id]).not.toEqual(initial[id]);
        }
        expect(synchronizeLaneChangeTrajectories(updated, fixture)).toBe(
            updated,
        );
    });

    it('clears only a cancelled maneuver', () => {
        const fixture = createLaneChangeFixture('straight', 'simultaneous');
        request(fixture, 'A');
        request(fixture, 'B');
        const initial = synchronizeLaneChangeTrajectories({}, fixture);
        expect(fixture.simulation.cancelLaneChange('A')).toBe(true);
        const updated = removeLaneChangeTrajectory(initial, 'A');
        expect(updated.A).toBeUndefined();
        expect(updated.B).toBe(initial.B);
        expect(removeLaneChangeTrajectory(updated, 'A')).toBe(updated);
        expect(synchronizeLaneChangeTrajectories(updated, fixture)).toBe(
            updated,
        );
    });

    it('clears a trajectory rejected after signaling', () => {
        const fixture = createLaneChangeFixture('straight', 'gap-closes');
        request(fixture, 'A');
        const initial = synchronizeLaneChangeTrajectories({}, fixture);
        expect(initial.A).toBeDefined();
        fixture.simulation.resume();
        advanceUntil(
            fixture,
            () => fixture.simulation.getLaneChange('A') === null,
        );
        expect(fixture.simulation.getLaneChangeRejection('A')).not.toBeNull();
        expect(
            synchronizeLaneChangeTrajectories(initial, fixture).A,
        ).toBeUndefined();
    });

    it('clears the previous trajectory when a new request is rejected', () => {
        const fixture = createLaneChangeFixture('straight', 'occupied-target');
        const old: LaneChangeTrajectories = { A: [{ x: 1, z: 2 }] };
        expect(
            requestFixtureLaneChange(fixture, 'left', 'A', true).success,
        ).toBe(false);
        expect(removeLaneChangeTrajectory(old, 'A')).toEqual({});
    });

    it('retains the executed geometry after completion until reset or another request', () => {
        const fixture = createLaneChangeFixture('straight', 'safe-gap');
        request(fixture, 'A');
        let trajectories = synchronizeLaneChangeTrajectories({}, fixture);
        fixture.simulation.resume();
        advanceUntil(
            fixture,
            () => fixture.simulation.getLaneChange('A')?.phase === 'executing',
        );
        trajectories = synchronizeLaneChangeTrajectories(trajectories, fixture);
        const executed = trajectories.A;
        advanceUntil(
            fixture,
            () => fixture.simulation.getLaneChange('A') === null,
        );
        expect(fixture.simulation.getLaneChangeRejection('A')).toBeNull();
        expect(synchronizeLaneChangeTrajectories(trajectories, fixture)).toBe(
            trajectories,
        );
        expect(trajectories.A).toBe(executed);
        expect(removeLaneChangeTrajectory(trajectories, 'A')).toEqual({});

        resetLaneChangeFixture(fixture);
        trajectories = {};
        expect(
            synchronizeLaneChangeTrajectories(trajectories, fixture),
        ).toEqual({});
    });
});

function request(fixture: LaneChangeFixture, id: string): void {
    expect(requestFixtureLaneChange(fixture, 'left', id, true).success).toBe(
        true,
    );
}

function advanceUntil(
    fixture: LaneChangeFixture,
    condition: () => boolean,
): void {
    for (let step = 0; step < 600 && !condition(); step += 1) {
        fixture.simulation.advance(1 / 60);
    }
    expect(condition()).toBe(true);
}
