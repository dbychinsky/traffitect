/**
 * Identifies the player preference for HUD composition.
 */
export type InterfaceMode = 'auto' | 'desktop' | 'mobile';

/**
 * Identifies the HUD composition currently presented to the player.
 */
export type InterfaceLayout = Exclude<InterfaceMode, 'auto'>;

/**
 * Represents browser capabilities used to choose an automatic HUD composition.
 */
export interface InterfaceCapabilities {
    readonly hasCoarsePointer: boolean;
    readonly hasFinePointer: boolean;
    readonly hasHover: boolean;
    readonly hasTouch: boolean;
    readonly viewportHeight: number;
    readonly viewportWidth: number;
}

const MOBILE_MINIMUM_WIDTH: number = 768;
const MOBILE_LANDSCAPE_HEIGHT: number = 520;

/**
 * Resolves the effective HUD composition without observing transient input events.
 */
export function resolveAutomaticInterfaceLayout(
    capabilities: InterfaceCapabilities,
): InterfaceLayout {
    const isTouchFirst: boolean =
        capabilities.hasCoarsePointer &&
        (!capabilities.hasFinePointer || !capabilities.hasHover);
    const isCompactTouchLandscape: boolean =
        capabilities.hasTouch &&
        capabilities.hasCoarsePointer &&
        capabilities.viewportWidth >= MOBILE_MINIMUM_WIDTH &&
        capabilities.viewportHeight <= MOBILE_LANDSCAPE_HEIGHT;

    return isTouchFirst || isCompactTouchLandscape ? 'mobile' : 'desktop';
}

/**
 * Resolves a forced preference or the deterministic automatic layout.
 */
export function resolveInterfaceLayout(
    preference: InterfaceMode,
    capabilities: InterfaceCapabilities,
): InterfaceLayout {
    return preference === 'auto'
        ? resolveAutomaticInterfaceLayout(capabilities)
        : preference;
}

/**
 * Reads stable browser capabilities without using the user agent or recent input.
 */
export function getBrowserInterfaceCapabilities(): InterfaceCapabilities {
    if (typeof window.matchMedia !== 'function') {
        return {
            hasCoarsePointer: false,
            hasFinePointer: true,
            hasHover: true,
            hasTouch: false,
            viewportHeight: window.innerHeight,
            viewportWidth: window.innerWidth,
        };
    }
    const coarsePointer: MediaQueryList =
        window.matchMedia('(pointer: coarse)');
    const finePointer: MediaQueryList = window.matchMedia('(pointer: fine)');
    const hover: MediaQueryList = window.matchMedia('(hover: hover)');
    const anyCoarsePointer: MediaQueryList = window.matchMedia(
        '(any-pointer: coarse)',
    );

    return {
        hasCoarsePointer: coarsePointer.matches || anyCoarsePointer.matches,
        hasFinePointer: finePointer.matches,
        hasHover: hover.matches,
        hasTouch: navigator.maxTouchPoints > 0 || anyCoarsePointer.matches,
        viewportHeight: window.innerHeight,
        viewportWidth: window.innerWidth,
    };
}
