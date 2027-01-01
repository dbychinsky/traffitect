import { STATION_APRON_WIDTHS } from '#/scenery/siteGround';
import { toMapPoint } from '#/roadService/mapPose';
import { SCENERY_KINDS, type SceneryObject } from '#/scenery/scenery';
import type { RoadPoint } from '#/roads/model';

/**
 * Describes a paved approach in map coordinates.
 */
export interface DrivewayAccess {
    readonly corners: readonly RoadPoint[];
    readonly object: SceneryObject;
    readonly centerX: number;
    readonly width: number;
}

/**
 * Returns vehicle approaches, excluding pedestrian-only paths.
 */
export function getDrivewayAccesses(
    scenery: readonly SceneryObject[],
): readonly DrivewayAccess[] {
    return scenery.flatMap((object) => {
        const dimensions = getDrivewayDimensions(object);
        if (dimensions === null) return [];
        const [centerX, width] = dimensions;
        const halfDepth: number =
            SCENERY_KINDS[object.kind].footprint.depth / 2;
        const halfWidth: number = width / 2;
        const corners: readonly RoadPoint[] = [
            toMapPoint(object, centerX - halfWidth, -halfDepth),
            toMapPoint(object, centerX + halfWidth, -halfDepth),
            toMapPoint(object, centerX + halfWidth, halfDepth),
            toMapPoint(object, centerX - halfWidth, halfDepth),
        ];
        return [{ corners, object, centerX, width }];
    });
}

function getDrivewayDimensions(
    object: SceneryObject,
): readonly [number, number] | null {
    switch (object.kind) {
        case 'driveway':
            return [0, 1.1];
        case 'parking-entrance':
            return [0, 1.1];
        case 'station-apron':
            return [0, STATION_APRON_WIDTHS[object.variant]];
        case 'home-driveway':
            return [0.62, object.variant === 0 ? 0.54 : 1];
        case 'shop-forecourt':
            return [0.4, 1.6];
        default:
            return null;
    }
}
