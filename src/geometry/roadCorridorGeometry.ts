import {
    DEFAULT_CURVE_FLATTENING_ERROR,
    DEFAULT_CURVE_SUBDIVISION_DEPTH,
    sampleCubicBezier,
    type CurveGeometryOptions,
} from '#/geometry/cubicBezier';
import {
    flattenCenterline,
    tangentOfCenterline,
    type CenterlineGeometry,
} from '#/geometry/roadCenterlineGeometry';
import type { WorldPoint } from '#/geometry/roadGeometryTypes';

const CORRIDOR_EPSILON = 1e-9;

/** Shared curve sampling policy for preview and committed corridor geometry. */
export const ROAD_CORRIDOR_GEOMETRY_OPTIONS = {
    flatteningError: DEFAULT_CURVE_FLATTENING_ERROR,
    maxSubdivisionDepth: DEFAULT_CURVE_SUBDIVISION_DEPTH,
} as const;

/** One finite-width corridor sample with exact source parameter and offsets. */
export interface RoadCorridorSample {
    readonly position: WorldPoint;
    readonly parameter: number;
    readonly tangent: WorldPoint;
    readonly left: WorldPoint;
    readonly right: WorldPoint;
}

/** Result of deriving finite-width corridor samples from a source centerline. */
export type RoadCorridorSamplesResult =
    | {
          readonly status: 'valid';
          readonly samples: readonly RoadCorridorSample[];
      }
    | {
          readonly status: 'rejected';
          readonly reason: 'invalid-width' | 'unusable-tangent';
      };

/** Calculates shared centerline, tangent, and width-offset samples. */
export function createRoadCorridorSamples(
    geometry: CenterlineGeometry,
    width: number,
    options: CurveGeometryOptions = ROAD_CORRIDOR_GEOMETRY_OPTIONS,
): RoadCorridorSamplesResult {
    if (!Number.isFinite(width) || width <= 0) {
        return { status: 'rejected', reason: 'invalid-width' };
    }
    const centerlineSamples = flattenCenterline(geometry, options);
    const halfWidth = width / 2;
    const samples: RoadCorridorSample[] = [];
    for (const centerlineSample of centerlineSamples) {
        const tangent = resolveCorridorTangent(
            geometry,
            centerlineSample.parameter,
        );
        if (tangent === undefined) {
            return { status: 'rejected', reason: 'unusable-tangent' };
        }
        const normal = { x: -tangent.z, z: tangent.x };
        samples.push({
            position: centerlineSample.position,
            parameter: centerlineSample.parameter,
            tangent,
            left: offsetPoint(centerlineSample.position, normal, halfWidth),
            right: offsetPoint(centerlineSample.position, normal, -halfWidth),
        });
    }
    return { status: 'valid', samples };
}

function resolveCorridorTangent(
    geometry: CenterlineGeometry,
    parameter: number,
): WorldPoint | undefined {
    if (geometry.kind === 'cubic-bezier') {
        return sampleCubicBezier(geometry.curve, parameter).tangent;
    }
    return tangentOfCenterline(geometry, parameter);
}

function offsetPoint(
    point: WorldPoint,
    direction: WorldPoint,
    distance: number,
): WorldPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}

/** Checks that the sampled centerline spans a positive distance. */
export function hasPositiveCorridorLength(
    samples: readonly RoadCorridorSample[],
): boolean {
    const first = samples[0];
    const last = samples[samples.length - 1];
    return (
        first !== undefined &&
        last !== undefined &&
        Math.hypot(
            last.position.x - first.position.x,
            last.position.z - first.position.z,
        ) > CORRIDOR_EPSILON
    );
}
