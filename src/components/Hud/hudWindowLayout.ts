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
    | 'mobile-history'
    | 'object-statistics'
    | 'scenario-goals'
    | 'settings'
    | 'touch-settings'
    | 'tools'
    | 'traffic'
    | 'traffic-demand'
    | 'traffic-statistics';

/**
 * Stores a viewport-relative top-left position in CSS pixels.
 */
export interface HudWindowPosition {
    readonly x: number;
    readonly y: number;
}

/**
 * Describes a viewport rectangle that a movable HUD window must avoid.
 */
export interface HudWindowObstacle {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
}

const HUD_WINDOW_COLLISION_GAP: number = 8;

/**
 * Places mobile windows directly below the status bar.
 */
export const MOBILE_HUD_WINDOW_POSITION: HudWindowPosition = Object.freeze({
    x: 8,
    y: 60,
});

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
 * Finds the nearest clamped position that does not overlap HUD obstacles.
 */
export function getNonOverlappingHudWindowPosition(
    position: HudWindowPosition,
    windowWidth: number,
    windowHeight: number,
    viewportWidth: number,
    viewportHeight: number,
    obstacles: readonly HudWindowObstacle[],
): HudWindowPosition {
    const desiredPosition: HudWindowPosition = clampHudWindowPosition(
        position,
        windowWidth,
        windowHeight,
        viewportWidth,
        viewportHeight,
    );
    const maxX: number = Math.max(0, viewportWidth - windowWidth);
    const maxY: number = Math.max(0, viewportHeight - windowHeight);
    const candidateXs: number[] = uniquePositions([
        desiredPosition.x,
        0,
        maxX,
        ...obstacles.flatMap((obstacle) => [
            obstacle.left - windowWidth - HUD_WINDOW_COLLISION_GAP,
            obstacle.left + obstacle.width + HUD_WINDOW_COLLISION_GAP,
        ]),
    ]).map((x) => clamp(x, 0, maxX));
    const candidateYs: number[] = uniquePositions([
        desiredPosition.y,
        0,
        maxY,
        ...obstacles.flatMap((obstacle) => [
            obstacle.top - windowHeight - HUD_WINDOW_COLLISION_GAP,
            obstacle.top + obstacle.height + HUD_WINDOW_COLLISION_GAP,
        ]),
    ]).map((y) => clamp(y, 0, maxY));
    const candidates: HudWindowPosition[] = candidateXs.flatMap((x) =>
        candidateYs.map((y) => ({ x, y })),
    );

    return (
        candidates
            .filter((candidate) =>
                obstacles.every((obstacle) =>
                    doesNotOverlap(
                        candidate,
                        windowWidth,
                        windowHeight,
                        obstacle,
                    ),
                ),
            )
            .sort(
                (first, second) =>
                    distanceSquared(first, desiredPosition) -
                    distanceSquared(second, desiredPosition),
            )[0] ?? desiredPosition
    );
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

function uniquePositions(positions: readonly number[]): number[] {
    return [...new Set(positions)];
}

function doesNotOverlap(
    position: HudWindowPosition,
    windowWidth: number,
    windowHeight: number,
    obstacle: HudWindowObstacle,
): boolean {
    return !(
        position.x <
            obstacle.left + obstacle.width + HUD_WINDOW_COLLISION_GAP &&
        position.x + windowWidth + HUD_WINDOW_COLLISION_GAP > obstacle.left &&
        position.y <
            obstacle.top + obstacle.height + HUD_WINDOW_COLLISION_GAP &&
        position.y + windowHeight + HUD_WINDOW_COLLISION_GAP > obstacle.top
    );
}

function distanceSquared(
    first: HudWindowPosition,
    second: HudWindowPosition,
): number {
    return (first.x - second.x) ** 2 + (first.y - second.y) ** 2;
}
