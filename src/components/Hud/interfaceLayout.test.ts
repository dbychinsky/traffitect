import { describe, expect, it } from 'vitest';
import {
    resolveAutomaticInterfaceLayout,
    resolveInterfaceLayout,
} from '#/components/Hud/interfaceLayout';

describe('interface layout detection', () => {
    it('keeps a narrow desktop browser in the desktop composition', () => {
        expect(
            resolveAutomaticInterfaceLayout({
                hasCoarsePointer: false,
                hasFinePointer: true,
                hasHover: true,
                hasTouch: false,
                viewportHeight: 600,
                viewportWidth: 390,
            }),
        ).toBe('desktop');
    });

    it('uses the mobile composition for touch-first phones in either orientation', () => {
        expect(
            resolveAutomaticInterfaceLayout({
                hasCoarsePointer: true,
                hasFinePointer: false,
                hasHover: false,
                hasTouch: true,
                viewportHeight: 390,
                viewportWidth: 844,
            }),
        ).toBe('mobile');
    });

    it('keeps hybrid computers in the desktop composition', () => {
        expect(
            resolveAutomaticInterfaceLayout({
                hasCoarsePointer: true,
                hasFinePointer: true,
                hasHover: true,
                hasTouch: true,
                viewportHeight: 800,
                viewportWidth: 1280,
            }),
        ).toBe('desktop');
    });

    it('honours both manual overrides', () => {
        const phoneCapabilities = {
            hasCoarsePointer: true,
            hasFinePointer: false,
            hasHover: false,
            hasTouch: true,
            viewportHeight: 844,
            viewportWidth: 390,
        };

        expect(resolveInterfaceLayout('desktop', phoneCapabilities)).toBe(
            'desktop',
        );
        expect(resolveInterfaceLayout('mobile', phoneCapabilities)).toBe(
            'mobile',
        );
    });
});
