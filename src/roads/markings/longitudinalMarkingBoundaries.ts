import {
    getRoadWidth,
    isOneWayRoadProfile,
    isWideRoadProfile,
    type RoadProfile,
} from '#/roads/model';
import type {
    LongitudinalMarkingPattern,
    LongitudinalMarkingRole,
    RoadMarkingStandard,
} from '#/roads/markings/roadMarkingStandards';

/**
 * Identifies one logical longitudinal line of a road profile.
 *
 * Sides and divider indices are relative to the segment direction from its
 * start node to its end node. Right is the positive XZ normal `(-z, x)`.
 * Dividers are numbered from left to right.
 */
export type LongitudinalMarkingBoundaryId =
    'center' | 'edge:left' | 'edge:right' | `divider:${number}`;

/**
 * Identifies the solid side of an asymmetric solid and dashed line, relative to
 * the segment direction.
 */
export type LongitudinalMarkingSide = 'left' | 'right';

/**
 * Describes one logical longitudinal line of a road profile.
 */
export interface LongitudinalMarkingBoundary {
    readonly id: LongitudinalMarkingBoundaryId;
    /** Signed lateral offset from the road centre line. */
    readonly offset: number;
    readonly role: LongitudinalMarkingRole;
}

/**
 * Describes how a configured line looks from each side.
 *
 * Future lane changing reads this together with the regional traffic policy.
 * It never comes from rendered geometry.
 */
export interface LongitudinalMarkingSideLines {
    readonly left: LongitudinalSideLine;
    readonly right: LongitudinalSideLine;
}

/**
 * Identifies the line a vehicle sees when it would cross a marking.
 */
export type LongitudinalSideLine = 'dashed' | 'double-solid' | 'none' | 'solid';

/**
 * Returns the logical longitudinal lines of a road profile.
 *
 * The lines come from the lane layout, not from a regional presentation, so a
 * stored line keeps its meaning when the region changes.
 * A two-way road has a centre line between its directions. Every other lane
 * boundary is a same-direction divider. Both road edges are always present.
 */
export function getLongitudinalMarkingBoundaries(
    profile: RoadProfile,
    edgeInset: number,
): readonly LongitudinalMarkingBoundary[] {
    const width: number = getRoadWidth(profile);
    const laneCount: number = getLaneCount(profile);
    const isOneWay: boolean = isOneWayRoadProfile(profile);
    const boundaries: LongitudinalMarkingBoundary[] = [
        {
            id: 'edge:left',
            offset: -(width / 2 - edgeInset),
            role: 'road-edge',
        },
    ];
    let dividerIndex: number = 0;

    for (let lane: number = 1; lane < laneCount; lane += 1) {
        const offset: number = -width / 2 + (lane * width) / laneCount;
        const isCenter: boolean = !isOneWay && lane * 2 === laneCount;

        boundaries.push(
            isCenter
                ? { id: 'center', offset, role: 'opposing-direction-divider' }
                : {
                      id: `divider:${dividerIndex}`,
                      offset,
                      role: 'lane-divider',
                  },
        );
        if (!isCenter) {
            dividerIndex += 1;
        }
    }

    boundaries.push({
        id: 'edge:right',
        offset: width / 2 - edgeInset,
        role: 'road-edge',
    });

    return Object.freeze(boundaries.map((boundary) => Object.freeze(boundary)));
}

/**
 * Returns one logical line of a profile, or null when the profile has none
 * with that identity and role.
 */
export function findLongitudinalMarkingBoundary(
    profile: RoadProfile,
    edgeInset: number,
    id: string,
    role?: LongitudinalMarkingRole,
): LongitudinalMarkingBoundary | null {
    return (
        getLongitudinalMarkingBoundaries(profile, edgeInset).find(
            (boundary) =>
                boundary.id === id &&
                (role === undefined || boundary.role === role),
        ) ?? null
    );
}

/**
 * Returns whether the regional standard permits a pattern for a line role.
 */
export function isLongitudinalMarkingPatternAllowed(
    standard: RoadMarkingStandard,
    role: LongitudinalMarkingRole,
    pattern: LongitudinalMarkingPattern,
): boolean {
    return standard.longitudinalPatterns[role].includes(pattern);
}

/**
 * Returns the line seen from each side of a configured marking.
 *
 * An asymmetric line shows its solid stripe to the side named by
 * `solidSide` and its dashed stripe to the other side.
 */
export function getLongitudinalMarkingSideLines(
    pattern: LongitudinalMarkingPattern,
    solidSide: LongitudinalMarkingSide = 'left',
): LongitudinalMarkingSideLines {
    switch (pattern) {
        case 'dashed':
            return { left: 'dashed', right: 'dashed' };
        case 'disabled':
            return { left: 'none', right: 'none' };
        case 'double-solid':
            return { left: 'double-solid', right: 'double-solid' };
        case 'solid':
            return { left: 'solid', right: 'solid' };
        case 'solid-dashed':
            return solidSide === 'left'
                ? { left: 'solid', right: 'dashed' }
                : { left: 'dashed', right: 'solid' };
    }
}

function getLaneCount(profile: RoadProfile): number {
    if (profile === 'one-way-one-lane') {
        return 1;
    }

    return isWideRoadProfile(profile) ? 4 : 2;
}
