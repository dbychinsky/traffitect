import {
    isOneWayRoadProfile,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import type { TrafficSignStandardId } from '#/config/regions/trafficSignPresentation';
import {
    getPedestrianSignClearanceRadius,
    getStopYieldSignClearanceRadius,
} from '#/roads/trafficSignDimensions';

/**
 * A derived W11-2 and W16-7P assembly owned by one segment crosswalk.
 */
export interface PedestrianCrossingSignAssembly {
    readonly crosswalkId: string;
    readonly direction: RoadPoint;
    readonly headingRadians: number;
    readonly id: string;
    readonly position: RoadPoint;
}

const SIGN_LONGITUDINAL_OFFSET: number = 0.35;
const SIGN_LATERAL_OFFSET: number = 0.24;
const SIGN_ALTERNATIVE_STEP: number = 0.25;
const SIGN_MAXIMUM_ALTERNATIVE_OFFSET: number = 2;

/**
 * Generates the US warning-sign assemblies for effective pedestrian crossings.
 *
 * The signs are derived state. They are not persisted and do not enter the
 * STOP/YIELD traffic-control sign collection.
 */
export function buildPedestrianCrossingSignAssemblies(
    crosswalks: readonly RoadCrosswalk[],
    profilesBySegmentId: ReadonlyMap<string, RoadProfile>,
    standardId: TrafficSignStandardId,
    obstaclePositions: readonly RoadPoint[] = [],
): readonly PedestrianCrossingSignAssembly[] {
    if (standardId !== 'US') {
        return [];
    }

    const occupiedPositions: RoadPoint[] = [...obstaclePositions];
    const orderedCrosswalks: readonly RoadCrosswalk[] = [...crosswalks].sort(
        (first, second) => first.id.localeCompare(second.id),
    );
    const assemblies: PedestrianCrossingSignAssembly[] = [];

    for (const crosswalk of orderedCrosswalks) {
        const profile = profilesBySegmentId.get(crosswalk.approach.segmentId);
        if (profile === undefined) continue;

        for (const assembly of createAssemblies(crosswalk, profile)) {
            const position: RoadPoint = findAvailablePosition(
                assembly.position,
                assembly.direction,
                occupiedPositions,
            );
            assemblies.push(Object.freeze({ ...assembly, position }));
            occupiedPositions.push(position);
        }
    }

    return Object.freeze(assemblies);
}

function createAssemblies(
    crosswalk: RoadCrosswalk,
    profile: RoadProfile,
): readonly PedestrianCrossingSignAssembly[] {
    const directions: readonly RoadPoint[] =
        crosswalk.kind === 'junction' || isOneWayRoadProfile(profile)
            ? [crosswalk.travelDirection]
            : [
                  crosswalk.travelDirection,
                  {
                      x: -crosswalk.travelDirection.x,
                      z: -crosswalk.travelDirection.z,
                  },
              ];

    return directions.map((direction, index) => {
        const rightNormal: RoadPoint = {
            x: -direction.z,
            z: direction.x,
        };
        const signedEdge = getRightPavementEdgeOffset(crosswalk, direction);
        return Object.freeze({
            crosswalkId: crosswalk.id,
            direction: Object.freeze(direction),
            headingRadians: Math.atan2(direction.z, direction.x),
            id: `${crosswalk.id}:pedestrian-sign:${index}`,
            position: Object.freeze({
                x:
                    crosswalk.center.x -
                    direction.x * SIGN_LONGITUDINAL_OFFSET +
                    rightNormal.x * (signedEdge + SIGN_LATERAL_OFFSET),
                z:
                    crosswalk.center.z -
                    direction.z * SIGN_LONGITUDINAL_OFFSET +
                    rightNormal.z * (signedEdge + SIGN_LATERAL_OFFSET),
            }),
        });
    });
}

function findAvailablePosition(
    preferred: RoadPoint,
    direction: RoadPoint,
    occupiedPositions: readonly RoadPoint[],
): RoadPoint {
    const requiredDistance: number =
        getPedestrianSignClearanceRadius() + getStopYieldSignClearanceRadius();

    for (
        let offset: number = 0;
        offset <= SIGN_MAXIMUM_ALTERNATIVE_OFFSET;
        offset += SIGN_ALTERNATIVE_STEP
    ) {
        const candidate: RoadPoint = {
            x: preferred.x - direction.x * offset,
            z: preferred.z - direction.z * offset,
        };
        const isClear: boolean = occupiedPositions.every(
            (occupied) => getDistance(candidate, occupied) >= requiredDistance,
        );
        if (isClear) return Object.freeze(candidate);
    }

    return Object.freeze(preferred);
}

function getDistance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(second.x - first.x, second.z - first.z);
}

function getRightPavementEdgeOffset(
    crosswalk: RoadCrosswalk,
    direction: RoadPoint,
): number {
    const rightNormal: RoadPoint = {
        x: -direction.z,
        z: direction.x,
    };
    const alignment: number =
        rightNormal.x * crosswalk.crossingDirection.x +
        rightNormal.z * crosswalk.crossingDirection.z;
    return alignment >= 0
        ? crosswalk.roadEdgeOffsets[1]
        : -crosswalk.roadEdgeOffsets[0];
}
