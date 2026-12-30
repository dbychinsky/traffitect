import { expect, it } from 'vitest';
import { LETTER_STROKES } from '#/scene/models/letterStrokes';
import { TOWN_NAME } from '#/scenery/townName';

it('has strokes for every Latin letter and for the name of the town', () => {
    const letters: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ1';

    for (const letter of letters) {
        expect(LETTER_STROKES[letter]?.length, letter).toBeGreaterThan(0);
    }
    for (const letter of TOWN_NAME.toUpperCase()) {
        expect(LETTER_STROKES, letter).toHaveProperty([letter]);
    }
});
