import type { RoadNodeId, RoadSegmentId } from '#/roads/model';
import type {
    LaneDirection,
    LaneId,
    LaneMovementType,
} from '#/traffic/lanes/laneGraph';

/**
 * Identifies an incoming lane by its stable road segment and junction endpoint.
 *
 * The lane ID is derived from these fields and is never persisted as a rendered
 * mesh identifier or world position.
 */
export interface LaneMovementOwner {
    readonly direction: LaneDirection;
    readonly laneIndex: number;
    readonly nodeId: RoadNodeId;
    readonly segmentId: RoadSegmentId;
}

/**
 * Stores whether pavement paint is shown for a lane-use configuration.
 */
export type LaneUseArrowVisibility = 'hidden' | 'visible';

/**
 * Identifies an outgoing lane at the source owner's junction.
 */
export interface LaneConnectionDestination {
    readonly direction: LaneDirection;
    readonly laneIndex: number;
    readonly segmentId: RoadSegmentId;
}

/**
 * Stores the player-controlled lane movement policy and independent arrow state.
 *
 * Automatic configurations omit `allowedMovements` and restore the default
 * assignment policy. Custom configurations contain the selected movements.
 */
export type LaneMovementConfiguration =
    | (LaneMovementOwner & {
          readonly arrowVisibility: LaneUseArrowVisibility;
          readonly mode: 'automatic';
      })
    | (LaneMovementOwner & {
          readonly allowedMovements: readonly LaneMovementType[];
          readonly arrowVisibility: LaneUseArrowVisibility;
          readonly mode: 'custom';
      })
    | (LaneMovementOwner & {
          readonly destinations: readonly LaneConnectionDestination[];
          readonly arrowVisibility: LaneUseArrowVisibility;
          readonly mode: 'explicit';
      });

/**
 * Returns the lane ID derived from a semantic movement owner.
 */
export function createLaneMovementOwnerLaneId(
    owner: LaneMovementOwner,
): LaneId {
    return `${owner.segmentId}:${owner.direction}:${owner.laneIndex}`;
}

/**
 * Returns a deterministic semantic key for one lane-use configuration owner.
 */
export function createLaneMovementOwnerKey(owner: LaneMovementOwner): string {
    return `${owner.nodeId}:${owner.segmentId}:${owner.direction}:${owner.laneIndex}`;
}

/**
 * Returns the canonical ordered movement list without duplicates.
 */
export function normalizeLaneMovementTypes(
    movements: readonly LaneMovementType[],
): readonly LaneMovementType[] {
    const order: readonly LaneMovementType[] = ['left', 'straight', 'right'];

    return Object.freeze(
        order.filter((movement) => movements.includes(movement)),
    );
}
