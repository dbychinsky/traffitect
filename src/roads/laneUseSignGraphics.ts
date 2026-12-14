import type { LaneMovementType } from '#/traffic/lanes/laneGraph';

export interface LaneUseSignLaneGraphic {
    readonly movements: readonly LaneMovementType[];
    readonly only: boolean;
}

/**
 * Resolves each R3-8 lane face in the same order as its effective movements.
 */
export function resolveLaneUseSignLaneGraphics(
    lanes: readonly (readonly LaneMovementType[])[],
): readonly LaneUseSignLaneGraphic[] {
    return Object.freeze(
        lanes.map((lane) => {
            const movements: readonly LaneMovementType[] = Object.freeze(
                [...new Set(lane)].sort(compareMovements),
            );
            return Object.freeze({
                movements,
                only: movements.length === 1,
            });
        }),
    );
}

function compareMovements(
    first: LaneMovementType,
    second: LaneMovementType,
): number {
    const order: Readonly<Record<LaneMovementType, number>> = {
        left: 0,
        straight: 1,
        right: 2,
    };
    return order[first] - order[second];
}
