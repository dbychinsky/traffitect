import { describe, expect, it } from 'vitest';
import {
    advanceDetailFade,
    createDetailFade,
    DETAIL_FADE_SECONDS,
    resetDetailFade,
} from '#/scene/lod/detailFade';

describe('detail transitions', () => {
    it('shows a new object at once', () => {
        const fade = createDetailFade();

        expect(advanceDetailFade(fade, 1, 0, true)).toBe(1);
        expect(fade.previous).toBeNull();
        resetDetailFade(fade);
        expect(advanceDetailFade(fade, 2, 0, true)).toBe(2);
        expect(fade.previous).toBeNull();
    });

    it('finishes a transition before the next one starts', () => {
        const fade = createDetailFade();
        advanceDetailFade(fade, 2, 0, true);

        advanceDetailFade(fade, 1, 0.01, true);
        expect(fade).toEqual({ level: 1, previous: 2, progress: 0 });
        advanceDetailFade(fade, 0, DETAIL_FADE_SECONDS / 2, true);
        expect(fade.level).toBe(1);
        expect(fade.progress).toBeCloseTo(0.5);
        advanceDetailFade(fade, 0, DETAIL_FADE_SECONDS, true);
        expect(fade).toEqual({ level: 1, previous: null, progress: 1 });
        advanceDetailFade(fade, 0, 0.01, true);
        expect(fade).toEqual({ level: 0, previous: 1, progress: 0 });
    });

    it('changes an object outside the view without a transition', () => {
        const fade = createDetailFade();
        advanceDetailFade(fade, 2, 0, true);
        advanceDetailFade(fade, 0, 0.01, false);

        expect(fade).toEqual({ level: 0, previous: null, progress: 1 });
    });
});
