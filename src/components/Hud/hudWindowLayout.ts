import type { InterfaceLayout } from '#/components/Hud/interfaceLayout';

/**
 * Identifies a movable HUD window.
 */
export type HudWindowId =
    | 'camera'
    | 'catalogue'
    | 'construction'
    | 'diagnostics'
    | 'history'
    | 'settings'
    | 'touch-settings'
    | 'tools'
    | 'traffic';

/**
 * Stores a viewport-relative top-left position in CSS pixels.
 */
export interface HudWindowPosition {
    readonly x: number;
    readonly y: number;
}

/**
 * Provides a position that keeps a window fully reachable in the viewport.
 */
export function clampHudWindowPosition(
    position: HudWindowPosition,
    windowWidth: number,
    windowHeight: number,
    viewportWidth: number,
    viewportHeight: number,
): HudWindowPosition {
    return {
        x: clamp(position.x, 0, Math.max(0, viewportWidth - windowWidth)),
        y: clamp(position.y, 0, Math.max(0, viewportHeight - windowHeight)),
    };
}

/**
 * Selects an independent persisted layout bucket.
 */
export function getHudLayoutBucket(
    layout: InterfaceLayout,
    viewportWidth: number,
    viewportHeight: number,
): string {
    if (layout === 'desktop') {
        return 'desktop';
    }
    return viewportWidth > viewportHeight
        ? 'mobile-landscape'
        : 'mobile-portrait';
}

function clamp(value: number, minimum: number, maximum: number): number {
    return Math.min(Math.max(value, minimum), maximum);
}
