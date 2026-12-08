import { describe, expect, it } from 'vitest';
import {
    resolveTrafficSignalAdmission,
    type TrafficSignalAdmissionContext,
} from '#/traffic/signals/trafficSignalAdmission';

describe('traffic signal admission', () => {
    it('never permits a red indication and permits protected green', () => {
        expect(resolveTrafficSignalAdmission('red', 0, 3, 2)).toBe('stopped');
        expect(resolveTrafficSignalAdmission('green', 0, 3, 2)).toBe(
            'protected',
        );
    });

    it('marks permissive green for yielding and keeps prohibited movements stopped', () => {
        expect(
            resolveTrafficSignalAdmission(
                'red',
                0,
                3,
                2,
                undefined,
                'permissive',
            ),
        ).toBe('stopped');
        expect(
            resolveTrafficSignalAdmission(
                'green',
                0,
                3,
                2,
                undefined,
                'permissive',
            ),
        ).toBe('permissive');
        expect(
            resolveTrafficSignalAdmission(
                'green',
                0,
                3,
                2,
                undefined,
                'prohibited',
            ),
        ).toBe('stopped');
        expect(
            resolveTrafficSignalAdmission(
                'green',
                0,
                3,
                2,
                undefined,
                'protected',
            ),
        ).toBe('protected');
    });

    it('stops safely on yellow when there is enough stopping distance', () => {
        expect(resolveTrafficSignalAdmission('yellow', 8, 2, 2)).toBe(
            'stopped',
        );
    });

    it('allows a committed yellow approach to clear instead of stopping in the junction', () => {
        expect(resolveTrafficSignalAdmission('yellow', 1, 3, 2)).toBe(
            'protected',
        );
        expect(
            resolveTrafficSignalAdmission(
                'yellow',
                1,
                3,
                2,
                undefined,
                'permissive',
            ),
        ).toBe('permissive');
        expect(
            resolveTrafficSignalAdmission(
                'yellow',
                8,
                2,
                2,
                undefined,
                'permissive',
            ),
        ).toBe('stopped');
    });

    it('never admits a prohibited movement during yellow', () => {
        expect(
            resolveTrafficSignalAdmission(
                'yellow',
                1,
                3,
                2,
                undefined,
                'prohibited',
            ),
        ).toBe('stopped');
    });

    it('allows an eligible right turn on circular red after a completed stop', () => {
        expect(
            resolveTrafficSignalAdmission(
                'red',
                0.5,
                0,
                2,
                undefined,
                'protected',
                createRightOnRedContext(),
            ),
        ).toBe('right-on-red');
    });

    it('requires a completed stop and permits right turns only', () => {
        expect(
            resolveTrafficSignalAdmission(
                'red',
                0.5,
                0,
                2,
                undefined,
                'protected',
                createRightOnRedContext({ hasCompletedStop: false }),
            ),
        ).toBe('stopped');
        for (const movement of ['straight', 'left'] as const) {
            expect(
                resolveTrafficSignalAdmission(
                    'red',
                    0.5,
                    0,
                    2,
                    undefined,
                    'protected',
                    createRightOnRedContext({ movement }),
                ),
            ).toBe('stopped');
        }
    });

    it('honors controller and red-arrow prohibitions without changing green rights', () => {
        for (const context of [
            createRightOnRedContext({
                controllerRightOnRedPolicy: 'prohibited',
            }),
            createRightOnRedContext({
                movementRightOnRedPolicy: 'prohibited',
            }),
        ]) {
            expect(
                resolveTrafficSignalAdmission(
                    'red',
                    0.5,
                    0,
                    2,
                    undefined,
                    'protected',
                    context,
                ),
            ).toBe('stopped');
        }
        expect(
            resolveTrafficSignalAdmission(
                'green',
                0.5,
                0,
                2,
                undefined,
                'protected',
                createRightOnRedContext({
                    movementRightOnRedPolicy: 'prohibited',
                }),
            ),
        ).toBe('protected');
        expect(
            resolveTrafficSignalAdmission(
                'red',
                0.5,
                0,
                2,
                undefined,
                'protected',
                createRightOnRedContext({
                    controllerRightOnRedPolicy: 'prohibited',
                    movementRightOnRedPolicy: 'allowed',
                }),
            ),
        ).toBe('right-on-red');
    });

    it('rejects right-on-red during all-red and accepts an explicit policy override', () => {
        expect(
            resolveTrafficSignalAdmission(
                'red',
                0.5,
                0,
                2,
                undefined,
                'protected',
                createRightOnRedContext({ interval: 'all-red' }),
            ),
        ).toBe('stopped');
        expect(
            resolveTrafficSignalAdmission(
                'red',
                0.5,
                0,
                2,
                undefined,
                'protected',
                createRightOnRedContext({
                    regionalRightOnRedPolicy: 'prohibited',
                    controllerRightOnRedPolicy: 'allowed',
                }),
            ),
        ).toBe('right-on-red');
    });
});

function createRightOnRedContext(
    overrides: Partial<TrafficSignalAdmissionContext> = {},
): TrafficSignalAdmissionContext {
    return {
        hasCompletedStop: true,
        interval: 'green',
        movement: 'right',
        regionalRightOnRedPolicy: 'allowed',
        ...overrides,
    };
}
