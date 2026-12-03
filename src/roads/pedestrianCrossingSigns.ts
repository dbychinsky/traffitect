import {
    getRoadWidth,
    isAsymmetricRoadProfile,
    isOneWayRoadProfile,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import type { TrafficSignStandardId } from '#/config/regions/trafficSignPresentation';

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

/**
 * Generates the US warning-sign assemblies for effective mid-block crossings.
 *
 * The signs are derived state. They are not persisted and do not enter the
 * STOP/YIELD traffic-control sign collection.
 */
export function buildPedestrianCrossingSignAssemblies(
    crosswalks: readonly RoadCrosswalk[],
    profilesBySegmentId: ReadonlyMap<string, RoadProfile>,
    standardId: TrafficSignStandardId,
): readonly PedestrianCrossingSignAssembly[] {
    if (standardId !== 'US') {
        return [];
    }

    return Object.freeze(
        crosswalks
            .filter((crosswalk) => crosswalk.kind === 'segment')
            .flatMap((crosswalk) => {
                const profile = profilesBySegmentId.get(
                    crosswalk.approach.segmentId,
                );
                // The sign is placed from the balanced pavement edge, so an
                // asymmetric road gets no sign until sign integration.
                return profile === undefined || isAsymmetricRoadProfile(profile)
                    ? []
                    : createAssemblies(crosswalk, profile);
            })
            .sort((first, second) => first.id.localeCompare(second.id)),
    );
}

function createAssemblies(
    crosswalk: RoadCrosswalk,
    profile: RoadProfile,
): readonly PedestrianCrossingSignAssembly[] {
    const directions: readonly RoadPoint[] = isOneWayRoadProfile(profile)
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
        const edge = getRoadWidth(profile) / 2 + SIGN_LATERAL_OFFSET;
        return Object.freeze({
            crosswalkId: crosswalk.id,
            direction: Object.freeze(direction),
            headingRadians: Math.atan2(direction.z, direction.x),
            id: `${crosswalk.id}:pedestrian-sign:${index}`,
            position: Object.freeze({
                x:
                    crosswalk.center.x -
                    direction.x * SIGN_LONGITUDINAL_OFFSET +
                    rightNormal.x * edge,
                z:
                    crosswalk.center.z -
                    direction.z * SIGN_LONGITUDINAL_OFFSET +
                    rightNormal.z * edge,
            }),
        });
    });
}
