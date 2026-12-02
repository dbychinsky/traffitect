import {
    getRoadProfileDescriptor,
    type RoadPoint,
    type RoadProfileDefinition,
} from '#/roads/model';
import { calculatePathOffsetPoint } from '#/roads/roadGeometryPrimitives';

export const ROAD_END_CAP_SEGMENTS: number = 24;

/** Describes a circular pavement cap at one sampled road endpoint. */
export interface RoadEndCap {
    readonly center: RoadPoint;
    readonly radius: number;
}

/** Returns cap dimensions and center from the profile's signed pavement edges. */
export function getRoadEndCap(
    path: readonly RoadPoint[],
    profile: RoadProfileDefinition,
    endpoint: 'start' | 'end',
): RoadEndCap | null {
    if (path.length < 2) {
        return null;
    }

    const descriptor = getRoadProfileDescriptor(profile);
    const endpointIndex: number = endpoint === 'start' ? 0 : path.length - 1;
    const centerOffset: number =
        (descriptor.rightBoundaryOffset + descriptor.leftBoundaryOffset) / 2;

    return {
        center: calculatePathOffsetPoint(path, endpointIndex, centerOffset),
        radius: descriptor.pavedWidth / 2,
    };
}

/** Returns a triangle fan matching the rendered circular pavement cap. */
export function createRoadEndCapTriangles(
    cap: RoadEndCap,
): readonly (readonly [RoadPoint, RoadPoint, RoadPoint])[] {
    return Array.from({ length: ROAD_END_CAP_SEGMENTS }, (_, index) => {
        const startAngle: number =
            (index / ROAD_END_CAP_SEGMENTS) * Math.PI * 2;
        const endAngle: number =
            ((index + 1) / ROAD_END_CAP_SEGMENTS) * Math.PI * 2;

        return [
            cap.center,
            createCapPoint(cap, startAngle),
            createCapPoint(cap, endAngle),
        ];
    });
}

function createCapPoint(cap: RoadEndCap, angle: number): RoadPoint {
    return {
        x: cap.center.x + Math.cos(angle) * cap.radius,
        z: cap.center.z + Math.sin(angle) * cap.radius,
    };
}
