import { sceneColors } from '#/shared/theme/colors';
import type { LaneMovementType } from '#/traffic/lanes/laneGraph';

/** Diagnostic colour of each junction movement type. */
export const LANE_MOVEMENT_COLORS: Readonly<Record<LaneMovementType, string>> =
    {
        left: sceneColors.laneMovementLeft,
        right: sceneColors.laneMovementRight,
        straight: sceneColors.laneMovementStraight,
    };
