import { describe, expect, it } from 'vitest';
import { resolveTrafficSignalAdmission } from '#/traffic/signals/trafficSignalAdmission';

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
});
