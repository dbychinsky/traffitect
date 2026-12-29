import type { DetailLevel } from '#/scene/lod/detailLevels';

/** Time in which one detail level dissolves into another one. */
export const DETAIL_FADE_SECONDS: number = 0.35;

/** Remembers the detail level of one object while it changes. */
export interface DetailFade {
    /** Level that the object has or is changing to. Null for a new object. */
    level: DetailLevel | null;
    /** Level that is still disappearing. Null while nothing changes. */
    previous: DetailLevel | null;
    /** Share of the change that is complete, from 0 to 1. */
    progress: number;
}

/** Creates the state of an object that was not drawn yet. */
export function createDetailFade(): DetailFade {
    return { level: null, previous: null, progress: 1 };
}

/** Forgets the level, so the next one appears without a transition. */
export function resetDetailFade(fade: DetailFade): void {
    fade.level = null;
    fade.previous = null;
    fade.progress = 1;
}

/**
 * Moves an object towards a detail level and returns its new level.
 *
 * An object that nobody sees changes at once. A transition always ends before
 * the next one starts, so a fast camera cannot make a level disappear suddenly.
 */
export function advanceDetailFade(
    fade: DetailFade,
    nextLevel: DetailLevel,
    deltaSeconds: number,
    isVisible: boolean,
): DetailLevel {
    if (fade.level === null || !isVisible) {
        fade.level = nextLevel;
        fade.previous = null;
        fade.progress = 1;
    } else if (fade.previous !== null) {
        fade.progress += deltaSeconds / DETAIL_FADE_SECONDS;
        if (fade.progress >= 1) {
            fade.previous = null;
            fade.progress = 1;
        }
    } else if (nextLevel !== fade.level) {
        fade.previous = fade.level;
        fade.level = nextLevel;
        fade.progress = 0;
    }

    return fade.level;
}
