import { describe, expect, it } from 'vitest';
import {
    clampHudWindowPosition,
    getHudLayoutBucket,
} from '#/components/Hud/hudWindowLayout';

describe('HUD window layout', () => {
    it('keeps a window reachable after viewport changes', () => {
        expect(
            clampHudWindowPosition({ x: 900, y: -4 }, 160, 80, 390, 844),
        ).toEqual({
            x: 230,
            y: 0,
        });
    });

    it('keeps desktop and mobile orientation preferences independent', () => {
        expect(getHudLayoutBucket('desktop', 390, 844)).toBe('desktop');
        expect(getHudLayoutBucket('mobile', 390, 844)).toBe('mobile-portrait');
        expect(getHudLayoutBucket('mobile', 844, 390)).toBe('mobile-landscape');
    });
});
