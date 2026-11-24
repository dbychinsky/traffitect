/**
 * Names the side that a turn signal flashes on.
 */
export type TurnSignalSide = 'left' | 'right';

/**
 * Describes every light and signal of one vehicle.
 *
 * This is pure simulation data.
 * It knows nothing about meshes or materials, so the renderer decides how each
 * signal looks and future systems, such as horns or sirens, can extend it.
 */
export interface VehicleSignalState {
    /**
     * Lit while the brake pedal would be pressed or the vehicle is held still.
     */
    readonly brakeLights: boolean;
    /**
     * Lit when the vehicle drives with its main beam or low beam on.
     */
    readonly headlights: boolean;
    /**
     * Flashes both turn signals at once.
     * Not used by traffic yet.
     */
    readonly hazardLights: boolean;
    /**
     * Flashes the headlights to let a long-waiting vehicle go first.
     */
    readonly headlightFlash: boolean;
    /**
     * Lit together with the headlights.
     */
    readonly tailLights: boolean;
    /**
     * The side that flashes for a planned or running turn, or null.
     */
    readonly turnSignal: TurnSignalSide | null;
}

/**
 * Signals of a vehicle that is not active.
 * Every light is off.
 */
export const SIGNALS_OFF: VehicleSignalState = Object.freeze({
    brakeLights: false,
    headlights: false,
    hazardLights: false,
    headlightFlash: false,
    tailLights: false,
    turnSignal: null,
});

/**
 * Flash frequency of turn signals and hazard lights.
 */
export const TURN_SIGNAL_FLASH_FREQUENCY_HERTZ: number = 1.5;
/**
 * Duration of the headlight flash that lets a waiting vehicle go first.
 */
export const HEADLIGHT_FLASH_SECONDS: number = 1.2;
/**
 * Flash frequency of a headlight flash, fast enough for a few short blinks.
 */
export const HEADLIGHT_FLASH_FREQUENCY_HERTZ: number = 3;

/**
 * Returns whether the flashing headlights of a vehicle are lit at the given
 * time.
 */
export function isHeadlightFlashLit(
    signals: VehicleSignalState,
    timeSeconds: number,
): boolean {
    if (!signals.headlightFlash) {
        return false;
    }

    const phase: number = (timeSeconds * HEADLIGHT_FLASH_FREQUENCY_HERTZ) % 1;

    return phase >= 0 && phase < 0.5;
}

/**
 * Returns whether a flashing lamp is lit at the given time.
 *
 * Every vehicle flashes in step, so the result depends on time only.
 * The lamp is lit during the first half of each period.
 */
export function isFlashingLampLit(timeSeconds: number): boolean {
    const phase: number = (timeSeconds * TURN_SIGNAL_FLASH_FREQUENCY_HERTZ) % 1;

    return phase >= 0 && phase < 0.5;
}

/**
 * Returns whether the left lamps of a vehicle are lit at the given time.
 */
export function isLeftTurnLampLit(
    signals: VehicleSignalState,
    timeSeconds: number,
): boolean {
    return (
        (signals.turnSignal === 'left' || signals.hazardLights) &&
        isFlashingLampLit(timeSeconds)
    );
}

/**
 * Returns whether the right lamps of a vehicle are lit at the given time.
 */
export function isRightTurnLampLit(
    signals: VehicleSignalState,
    timeSeconds: number,
): boolean {
    return (
        (signals.turnSignal === 'right' || signals.hazardLights) &&
        isFlashingLampLit(timeSeconds)
    );
}
