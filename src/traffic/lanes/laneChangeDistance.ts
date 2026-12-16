import type { Lane } from '#/traffic/lanes/laneGraph';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';

/**
 * Describes the physical and road constraints for one lane-change request.
 */
export interface LaneChangeDistanceRequest {
    readonly availableDistance: number;
    readonly source: Lane;
    readonly startDistance: number;
    readonly speed: number;
    readonly target: Lane;
    readonly vehicleLength: number;
    readonly vehicleWidth: number;
}

/**
 * Reports a speed-dependent lane-change distance or why it cannot be used.
 */
export type LaneChangeDistanceResult =
    | {
          readonly success: true;
          readonly durationSeconds: number;
          readonly longitudinalDistance: number;
      }
    | {
          readonly success: false;
          readonly reason:
              'invalid-geometry' | 'invalid-request' | 'insufficient-distance';
      };

const TARGET_DURATION_SECONDS: number = 3;
const MAXIMUM_DURATION_SECONDS: number = 3.5;

/**
 * Calculates a comfortable maneuver distance from speed and local road geometry.
 *
 * A result is rejected when vehicle dimensions, local curvature, or remaining
 * road distance cannot fit the trajectory within the maximum maneuver duration.
 */
export function calculateLaneChangeDistance(
    request: LaneChangeDistanceRequest,
): LaneChangeDistanceResult {
    if (!isValidRequest(request)) {
        return { success: false, reason: 'invalid-request' };
    }

    const sourceMetrics = createVehiclePathMetrics(request.source.centerline);
    const targetMetrics = createVehiclePathMetrics(request.target.centerline);
    if (sourceMetrics === null || targetMetrics === null) {
        return { success: false, reason: 'invalid-geometry' };
    }

    const laneSeparation: number = measureLaneSeparation(
        sourceMetrics,
        targetMetrics,
        request.startDistance,
    );
    if (!Number.isFinite(laneSeparation) || laneSeparation <= 0) {
        return { success: false, reason: 'invalid-geometry' };
    }
    const curvatureWindow: number = Math.min(
        request.availableDistance,
        Math.max(laneSeparation * 4, request.speed * TARGET_DURATION_SECONDS),
    );
    const curvature: number = Math.max(
        estimateLocalCurvature(
            sourceMetrics,
            request.startDistance,
            curvatureWindow,
        ),
        estimateLocalCurvature(
            targetMetrics,
            request.startDistance,
            curvatureWindow,
        ),
    );
    const geometricDistance: number = Math.max(
        request.vehicleLength * 2,
        laneSeparation + request.vehicleWidth,
    );
    const curvatureAdjustedDistance: number =
        geometricDistance * (1 + curvature * laneSeparation * 2);
    const longitudinalDistance: number = Math.max(
        request.speed * TARGET_DURATION_SECONDS,
        curvatureAdjustedDistance,
    );
    const durationSeconds: number = longitudinalDistance / request.speed;

    if (
        longitudinalDistance > request.availableDistance ||
        durationSeconds > MAXIMUM_DURATION_SECONDS
    ) {
        return { success: false, reason: 'insufficient-distance' };
    }

    return {
        success: true,
        durationSeconds,
        longitudinalDistance,
    };
}

function isValidRequest(request: LaneChangeDistanceRequest): boolean {
    return (
        Number.isFinite(request.startDistance) &&
        request.startDistance >= 0 &&
        Number.isFinite(request.speed) &&
        request.speed > 0 &&
        Number.isFinite(request.availableDistance) &&
        request.availableDistance > 0 &&
        Number.isFinite(request.source.width) &&
        request.source.width > 0 &&
        Number.isFinite(request.vehicleLength) &&
        request.vehicleLength > 0 &&
        Number.isFinite(request.vehicleWidth) &&
        request.vehicleWidth > 0
    );
}

function estimateLocalCurvature(
    metrics: NonNullable<ReturnType<typeof createVehiclePathMetrics>>,
    startDistance: number,
    availableDistance: number,
): number {
    const endDistance: number = Math.min(
        metrics.length,
        startDistance + availableDistance,
    );
    if (startDistance >= endDistance) return 0;

    const startHeading: number = sampleVehiclePath(
        metrics,
        startDistance,
    ).headingRadians;
    const endHeading: number = sampleVehiclePath(
        metrics,
        endDistance,
    ).headingRadians;
    const headingChange: number = Math.atan2(
        Math.sin(endHeading - startHeading),
        Math.cos(endHeading - startHeading),
    );

    return Math.abs(headingChange) / (endDistance - startDistance);
}

function measureLaneSeparation(
    sourceMetrics: NonNullable<ReturnType<typeof createVehiclePathMetrics>>,
    targetMetrics: NonNullable<ReturnType<typeof createVehiclePathMetrics>>,
    startDistance: number,
): number {
    const sourcePosition: { readonly x: number; readonly z: number } =
        sampleVehiclePath(sourceMetrics, startDistance).position;
    let nearestDistance: number = Number.POSITIVE_INFINITY;

    for (
        let index: number = 1;
        index < targetMetrics.points.length;
        index += 1
    ) {
        const start = targetMetrics.points[index - 1];
        const end = targetMetrics.points[index];
        const deltaX: number = end.x - start.x;
        const deltaZ: number = end.z - start.z;
        const segmentLengthSquared: number = deltaX ** 2 + deltaZ ** 2;
        if (segmentLengthSquared === 0) continue;

        const projection: number = Math.max(
            0,
            Math.min(
                1,
                ((sourcePosition.x - start.x) * deltaX +
                    (sourcePosition.z - start.z) * deltaZ) /
                    segmentLengthSquared,
            ),
        );
        nearestDistance = Math.min(
            nearestDistance,
            Math.hypot(
                sourcePosition.x - (start.x + deltaX * projection),
                sourcePosition.z - (start.z + deltaZ * projection),
            ),
        );
    }

    return nearestDistance;
}
