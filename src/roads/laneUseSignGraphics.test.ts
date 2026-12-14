import { describe, expect, it } from 'vitest';
import { resolveLaneUseSignLaneGraphics } from '#/roads/laneUseSignGraphics';

describe('lane-use sign graphics', () => {
    it('keeps lane order and adds ONLY only to exclusive movements', () => {
        expect(
            resolveLaneUseSignLaneGraphics([
                ['left', 'straight'],
                ['straight'],
                ['right'],
            ]),
        ).toEqual([
            { movements: ['left', 'straight'], only: false },
            { movements: ['straight'], only: true },
            { movements: ['right'], only: true },
        ]);
    });

    it('normalizes duplicate and unordered movements deterministically', () => {
        expect(
            resolveLaneUseSignLaneGraphics([['right', 'left', 'left']]),
        ).toEqual([{ movements: ['left', 'right'], only: false }]);
    });
});
