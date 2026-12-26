import type { RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';

const SELECTION_LINE_ELEVATION: number = 0.08;

/**
 * Describes the closed outline of one selectable junction.
 */
export interface JunctionOutline {
    readonly nodeId: string;
    readonly points: readonly [number, number, number][];
}

/**
 * Creates outlines for junctions of three or more roads.
 *
 * A node that only joins two roads has no junction polygon and no outline.
 */
export function createJunctionOutlines(
    network: RoadNetwork,
): readonly JunctionOutline[] {
    return createRoadRenderLayout(network)
        .junctions.filter((junction) => junction.points.length > 0)
        .map((junction) => ({
            nodeId: junction.nodeId,
            points: createOutlinePoints(junction.points),
        }));
}

/**
 * Closes a polygon and lifts it above the pavement.
 */
export function createOutlinePoints(
    polygon: readonly RoadPoint[],
): readonly [number, number, number][] {
    return [...polygon, polygon[0]].map((point): [number, number, number] => [
        point.x,
        SELECTION_LINE_ELEVATION,
        point.z,
    ]);
}
