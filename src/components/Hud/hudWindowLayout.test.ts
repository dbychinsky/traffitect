import { describe, expect, it } from 'vitest';
import {
    clampHudWindowPosition,
    getNonOverlappingHudWindowPosition,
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

    it('moves a dragged window to the nearest clear position', () => {
        expect(
            getNonOverlappingHudWindowPosition(
                { x: 50, y: 50 },
                100,
                80,
                300,
                300,
                [{ left: 40, top: 40, width: 100, height: 100 }],
            ),
        ).toEqual({ x: 50, y: 148 });
    });

    it('keeps dragged windows inside the viewport while avoiding obstacles', () => {
        expect(
            getNonOverlappingHudWindowPosition(
                { x: 290, y: 290 },
                100,
                80,
                300,
                300,
                [{ left: 180, top: 180, width: 120, height: 120 }],
            ),
        ).toEqual({ x: 200, y: 92 });
    });

    it('keeps desktop and mobile orientation preferences independent', () => {
        expect(getHudLayoutBucket('desktop', 390, 844)).toBe('desktop');
        expect(getHudLayoutBucket('mobile', 390, 844)).toBe('mobile-portrait');
        expect(getHudLayoutBucket('mobile', 844, 390)).toBe('mobile-landscape');
    });
});
