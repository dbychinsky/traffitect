import {
    calculateRoadPathLength,
    type RoadCurveGuide,
} from '#/roads/roadGeometry';
import type {
    RoadMarking,
    RoadMarkingLayout,
} from '#/roads/markings/roadMarkings';
import type { Road, RoadDraft, RoadPoint } from '#/roads/model';
import type { RoadShape } from '#/state/roadEditorStore';
import { ROAD_ELEVATION } from '#/scene/roads/roadRenderGeometry';

const GUIDE_LABEL_ELEVATION: number = ROAD_ELEVATION + 0.16;

/**
 * Groups immutable markings by their semantic parent identifier.
 */
export function createRoadMarkingsByParentId(
    layout: RoadMarkingLayout,
): ReadonlyMap<string, readonly RoadMarking[]> {
    const markingsByParentId: Map<string, RoadMarking[]> = new Map();

    for (const marking of layout.markings) {
        const parentId: string = `${marking.parent.type}:${marking.parent.id}`;
        const markings: RoadMarking[] = markingsByParentId.get(parentId) ?? [];

        markings.push(marking);
        markingsByParentId.set(parentId, markings);
    }

    return markingsByParentId;
}

/**
 * Creates the current preview road from the editor draft.
 */
export function createPreviewRoad(
    draft: RoadDraft | null,
    selectedRoadShape: RoadShape,
): Road | null {
    if (draft === null || draft.previewPoint === null) {
        return null;
    }

    return {
        id: 'road-preview',
        profile: draft.profile,
        points:
            selectedRoadShape === 'curved'
                ? [...draft.points, draft.previewPoint]
                : [draft.points.at(-1)!, draft.previewPoint],
    };
}

/**
 * Returns a point at a normalized distance along a sampled path.
 */
export function getPointAtPathProgress(
    points: readonly RoadPoint[],
    progress: number,
): RoadPoint {
    const targetDistance: number = calculateRoadPathLength(points) * progress;
    let travelledDistance: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        const startPoint: RoadPoint = points[index];
        const endPoint: RoadPoint = points[index + 1];
        const segmentDistance: number = calculateDistance(startPoint, endPoint);

        if (travelledDistance + segmentDistance >= targetDistance) {
            const segmentProgress: number =
                segmentDistance === 0
                    ? 0
                    : (targetDistance - travelledDistance) / segmentDistance;

            return {
                x: startPoint.x + (endPoint.x - startPoint.x) * segmentProgress,
                z: startPoint.z + (endPoint.z - startPoint.z) * segmentProgress,
            };
        }

        travelledDistance += segmentDistance;
    }

    return points.at(-1)!;
}

/**
 * Returns the control point used to place a curve guide label.
 */
export function calculateCurveGuideLabelPoint(
    guide: RoadCurveGuide,
): RoadPoint {
    return {
        x: guide.controlPoint.x,
        z: guide.controlPoint.z,
    };
}

/**
 * Converts a ground-plane label point to a Three.js world position.
 */
export function toGuideLabelPosition(
    point: RoadPoint,
    groundOffset: RoadPoint,
): [number, number, number] {
    return [
        point.x + groundOffset.x,
        GUIDE_LABEL_ELEVATION,
        point.z + groundOffset.z,
    ];
}

/**
 * Returns the first point marker for a draft that has no preview endpoint.
 */
export function getDraftStartPoint(draft: RoadDraft | null): RoadPoint | null {
    if (
        draft === null ||
        draft.points.length !== 1 ||
        draft.previewPoint !== null
    ) {
        return null;
    }

    return draft.points[0];
}

function calculateDistance(from: RoadPoint, to: RoadPoint): number {
    return Math.hypot(to.x - from.x, to.z - from.z);
}
