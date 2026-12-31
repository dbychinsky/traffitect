import type { SceneryKind } from '#/scenery/scenery';
import {
    FIRE_YARD_BOUNDS,
    FIRE_YARD_DRIVEWAY_WIDTH,
    FIRE_YARD_DRIVEWAY_X,
    FIRE_YARD_SPACE_DEPTH,
} from '#/scenery/fireStationLayout';
import { POLICE_STATION_PARKING_Z } from '#/scenery/policeStationLayout';

/** Identifies the flagpole origin in the local coordinates of a scenery model. */
export type FlagpolePosition = readonly [x: number, y: number, z: number];

/** Fire station pole in the complete site's local coordinates. */
export const FIRE_FLAGPOLE: FlagpolePosition = [
    (FIRE_YARD_DRIVEWAY_X +
        FIRE_YARD_DRIVEWAY_WIDTH / 2 +
        FIRE_YARD_BOUNDS.right) /
        2,
    0,
    FIRE_YARD_BOUNDS.front + FIRE_YARD_SPACE_DEPTH / 2,
];
/** Police station pole in the complete site's local coordinates. */
export const POLICE_FLAGPOLE: FlagpolePosition = [
    0.55,
    0,
    -2.3 + POLICE_STATION_PARKING_Z,
];
/**
 * Places the attached corner of the medical center's hanging flag.
 */
export const MEDICAL_FLAG_BRACKET: FlagpolePosition = [0.45, 1.05, 1.12];
/** Describes whether the flag is fixed to a vertical pole or horizontal bracket. */
export type FlagMount = 'pole' | 'hanging';

/** Returns the mounting style for a scenery flag. */
export function getSceneryFlagMount(kind: SceneryKind): FlagMount {
    return kind === 'medical-center' ? 'hanging' : 'pole';
}
/** Returns the cloth origin for scenery models with an animated flag. */
export function getSceneryFlagpole(kind: SceneryKind): FlagpolePosition | null {
    if (kind === 'fire-station-complex') return FIRE_FLAGPOLE;
    if (kind === 'police-station') return POLICE_FLAGPOLE;
    if (kind === 'medical-center') return MEDICAL_FLAG_BRACKET;
    return null;
}
