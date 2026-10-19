import { SNAP_GRID } from '#/geometry/clipper2Adapter';
import type {
    CompiledRoadGeometry,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';

/** One segment of the canonical exterior boundary in world coordinates. */
export interface RoadExteriorBoundarySegment {
    readonly start: WorldPoint;
    readonly end: WorldPoint;
}

/** Derives only external edges from the canonical union, excluding internal seams. */
export function calculateRoadExteriorBoundarySegments(
    compiledGeometry: CompiledRoadGeometry,
): readonly RoadExteriorBoundarySegment[] {
    return compiledGeometry.produced.components.flatMap((component) =>
        createRingSegments(component.outer, compiledGeometry),
    );
}

function createRingSegments(
    ring: readonly { readonly x: number; readonly z: number }[],
    compiledGeometry: CompiledRoadGeometry,
): readonly RoadExteriorBoundarySegment[] {
    if (ring.length < 2) {
        return [];
    }
    return ring.map((point, index) => {
        const next = ring[(index + 1) % ring.length]!;
        return {
            start: toWorldPoint(point, compiledGeometry),
            end: toWorldPoint(next, compiledGeometry),
        };
    });
}

function toWorldPoint(
    point: { readonly x: number; readonly z: number },
    compiledGeometry: CompiledRoadGeometry,
): WorldPoint {
    return {
        x: compiledGeometry.frame.anchorX + point.x * SNAP_GRID,
        z: compiledGeometry.frame.anchorZ + point.z * SNAP_GRID,
    };
}
