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
    /** Flashes the beacons of an emergency vehicle. */
    readonly beacons?: boolean;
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
     * Elapsed simulated time of an optional two-flash gratitude sequence.
     * Undefined keeps the ordinary continuously flashing hazard behavior.
     */
    readonly hazardFlashElapsedSeconds?: number;
    /**
     * Flashes the headlights to let a long-waiting vehicle go first.
     */
    readonly headlightFlash: boolean;
    /**
     * Elapsed simulated time of a two-flash courtesy offer.
     * Undefined uses render time for standalone signal previews.
     */
    readonly headlightFlashElapsedSeconds?: number;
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
 * Duration of one courtesy headlight or gratitude hazard flash.
 */
export const COURTESY_FLASH_DURATION_SECONDS: number = 0.2;
/**
 * Dark interval between the two courtesy flashes.
 */
export const COURTESY_FLASH_INTERVAL_SECONDS: number = 0.25;
/**
 * Number of flashes in a courtesy offer and gratitude acknowledgement.
 */
export const COURTESY_FLASH_COUNT: number = 2;
/**
 * Complete duration of one two-flash courtesy signal sequence.
 */
export const COURTESY_FLASH_SEQUENCE_SECONDS: number =
    COURTESY_FLASH_DURATION_SECONDS * COURTESY_FLASH_COUNT +
    COURTESY_FLASH_INTERVAL_SECONDS;

/** Duration in which each side of the beacons flashes twice. */
const BEACON_CYCLE_SECONDS: number = 0.8;
const BEACON_FLASH_SECONDS: number = 0.12;
const BEACON_SECOND_FLASH_START: number = 0.18;
const WHITE_BEACON_CYCLE_SECONDS: number = 0.55;

/** Names the beacons that flash together. */
export type BeaconGroup = 'left' | 'right' | 'white';

/**
 * Returns whether a group of beacons is lit at the given time.
 *
 * The two sides alternate with double flashes, and the white light in the
 * middle has its own rhythm.
 */
export function isBeaconLit(
    signals: VehicleSignalState,
    group: BeaconGroup,
    timeSeconds: number,
): boolean {
    if (signals.beacons !== true) return false;
    if (group === 'white') {
        return timeSeconds % WHITE_BEACON_CYCLE_SECONDS < BEACON_FLASH_SECONDS;
    }

    const shift: number = group === 'left' ? 0 : BEACON_CYCLE_SECONDS / 2;
    const phase: number = (timeSeconds + shift) % BEACON_CYCLE_SECONDS;

    return (
        phase < BEACON_FLASH_SECONDS ||
        (phase >= BEACON_SECOND_FLASH_START &&
            phase < BEACON_SECOND_FLASH_START + BEACON_FLASH_SECONDS)
    );
}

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

    return isCourtesyFlashSequenceLit(
        signals.headlightFlashElapsedSeconds ?? timeSeconds,
    );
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
        (signals.turnSignal === 'left' && isFlashingLampLit(timeSeconds)) ||
        (signals.hazardLights && isHazardLightLit(signals, timeSeconds))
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
        (signals.turnSignal === 'right' && isFlashingLampLit(timeSeconds)) ||
        (signals.hazardLights && isHazardLightLit(signals, timeSeconds))
    );
}

/**
 * Returns whether a finite two-flash courtesy sequence is lit at an elapsed
 * simulated time.
 */
export function isCourtesyFlashSequenceLit(elapsedSeconds: number): boolean {
    if (
        elapsedSeconds < 0 ||
        elapsedSeconds >= COURTESY_FLASH_SEQUENCE_SECONDS
    ) {
        return false;
    }

    const secondFlashStart: number =
        COURTESY_FLASH_DURATION_SECONDS + COURTESY_FLASH_INTERVAL_SECONDS;

    return (
        elapsedSeconds < COURTESY_FLASH_DURATION_SECONDS ||
        (elapsedSeconds >= secondFlashStart &&
            elapsedSeconds < secondFlashStart + COURTESY_FLASH_DURATION_SECONDS)
    );
}

function isHazardLightLit(
    signals: VehicleSignalState,
    timeSeconds: number,
): boolean {
    return signals.hazardFlashElapsedSeconds === undefined
        ? isFlashingLampLit(timeSeconds)
        : isCourtesyFlashSequenceLit(signals.hazardFlashElapsedSeconds);
}
