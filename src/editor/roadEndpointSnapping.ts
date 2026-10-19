import type { RoadNetwork, WorldPoint } from '#/geometry/roadGeometryTypes';
import {
    projectPointOntoCenterline,
    resolveCenterlineGeometry,
} from '#/geometry/roadCenterlineGeometry';

/** The maximum screen distance at which an accepted road endpoint attracts the pointer. */
export const ROAD_ENDPOINT_SNAP_RADIUS_PX = 14;
export const ROAD_INTERIOR_SNAP_PARAMETER_MARGIN = 0.05;

/** A viewport coordinate used for screen-space endpoint matching. */
export interface ScreenPoint {
    readonly x: number;
    readonly y: number;
}

/** A confirmed source endpoint selected by screen-space proximity. */
export interface RoadEndpointSnap {
    readonly kind: 'endpoint';
    readonly nodeId: string;
    readonly position: WorldPoint;
    readonly distancePixels: number;
}

/** A confirmed source centerline interior selected by screen-space proximity. */
export interface RoadInteriorSnap {
    readonly kind: 'interior';
    readonly nodeId?: string;
    readonly segmentId: string;
    readonly position: WorldPoint;
    readonly parameter: number;
    readonly distancePixels: number;
    readonly join: {
        readonly segmentId: string;
        readonly parameter: number;
    };
}

/** A nearby centerline target that is intentionally not safe to split. */
export interface InvalidRoadSnap {
    readonly kind: 'invalid';
    readonly nodeId?: string;
    readonly segmentId: string;
    readonly position: WorldPoint;
    readonly parameter: number;
    readonly distancePixels: number;
    readonly reason: 'near-endpoint';
}

export type RoadSnapTarget =
    RoadEndpointSnap | RoadInteriorSnap | InvalidRoadSnap;

/** Finds the nearest referenced source endpoint within a zoom-independent screen radius. */
export function findNearestRoadEndpointSnap(
    network: RoadNetwork,
    pointer: ScreenPoint,
    projectWorldPoint: (point: WorldPoint) => ScreenPoint,
    radiusPixels: number = ROAD_ENDPOINT_SNAP_RADIUS_PX,
    worldPoint?: WorldPoint,
): RoadSnapTarget | undefined {
    const referencedNodeIds = collectReferencedNodeIds(network);
    let nearestEndpoint: RoadEndpointSnap | undefined;
    for (const nodeId of referencedNodeIds) {
        const node = network.nodes[nodeId];
        if (node === undefined) {
            continue;
        }
        const screenPosition = projectWorldPoint(node.position);
        const distancePixels = Math.hypot(
            screenPosition.x - pointer.x,
            screenPosition.y - pointer.y,
        );
        if (
            distancePixels > radiusPixels ||
            (nearestEndpoint !== undefined &&
                (distancePixels > nearestEndpoint.distancePixels ||
                    (distancePixels === nearestEndpoint.distancePixels &&
                        nodeId.localeCompare(nearestEndpoint.nodeId) >= 0)))
        ) {
            continue;
        }
        nearestEndpoint = {
            kind: 'endpoint',
            nodeId,
            position: node.position,
            distancePixels,
        };
    }
    if (nearestEndpoint !== undefined) {
        return nearestEndpoint;
    }

    if (worldPoint === undefined) {
        return undefined;
    }

    let nearestInterior: RoadInteriorSnap | undefined;
    let nearestInvalid: InvalidRoadSnap | undefined;
    for (const segment of Object.values(network.segments)) {
        const start = network.nodes[segment.startNodeId]?.position;
        const end = network.nodes[segment.endNodeId]?.position;
        if (start === undefined || end === undefined) {
            continue;
        }
        if (
            !isPointerNearSegmentHull(
                segment,
                start,
                end,
                pointer,
                radiusPixels,
                projectWorldPoint,
            )
        ) {
            continue;
        }
        const projection = projectPointOntoCenterline(
            resolveCenterlineGeometry(segment, start, end),
            worldPoint,
        );
        const projectedScreenPosition = projectWorldPoint(projection.position);
        const distancePixels = Math.hypot(
            projectedScreenPosition.x - pointer.x,
            projectedScreenPosition.y - pointer.y,
        );
        if (distancePixels > radiusPixels) {
            continue;
        }
        if (
            projection.parameter <= ROAD_INTERIOR_SNAP_PARAMETER_MARGIN ||
            projection.parameter >= 1 - ROAD_INTERIOR_SNAP_PARAMETER_MARGIN
        ) {
            const candidate: InvalidRoadSnap = {
                kind: 'invalid',
                segmentId: segment.id,
                position: projection.position,
                parameter: projection.parameter,
                distancePixels,
                reason: 'near-endpoint',
            };
            if (isBetterSegmentCandidate(candidate, nearestInvalid)) {
                nearestInvalid = candidate;
            }
            continue;
        }
        const candidate: RoadInteriorSnap = {
            kind: 'interior',
            segmentId: segment.id,
            position: projection.position,
            parameter: projection.parameter,
            distancePixels,
            join: {
                segmentId: segment.id,
                parameter: projection.parameter,
            },
        };
        if (isBetterSegmentCandidate(candidate, nearestInterior)) {
            nearestInterior = candidate;
        }
    }
    return nearestInterior ?? nearestInvalid;
}

/**
 * Rejects segments whose screen-space control polygon bounds stay farther than
 * the snap radius from the pointer. A Bezier curve lies inside its control
 * polygon, so this never rejects a segment that could be within the radius.
 */
function isPointerNearSegmentHull(
    segment: RoadNetwork['segments'][string],
    start: WorldPoint,
    end: WorldPoint,
    pointer: ScreenPoint,
    radiusPixels: number,
    projectWorldPoint: (point: WorldPoint) => ScreenPoint,
): boolean {
    const hull =
        segment.geometry?.kind === 'cubic-bezier'
            ? [
                  start,
                  segment.geometry.startControl,
                  segment.geometry.endControl,
                  end,
              ]
            : [start, end];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const point of hull) {
        const screen = projectWorldPoint(point);
        minX = Math.min(minX, screen.x);
        maxX = Math.max(maxX, screen.x);
        minY = Math.min(minY, screen.y);
        maxY = Math.max(maxY, screen.y);
    }
    return (
        pointer.x >= minX - radiusPixels &&
        pointer.x <= maxX + radiusPixels &&
        pointer.y >= minY - radiusPixels &&
        pointer.y <= maxY + radiusPixels
    );
}

function isBetterSegmentCandidate(
    candidate: RoadInteriorSnap | InvalidRoadSnap,
    current: RoadInteriorSnap | InvalidRoadSnap | undefined,
): boolean {
    return (
        current === undefined ||
        candidate.distancePixels < current.distancePixels ||
        (candidate.distancePixels === current.distancePixels &&
            (candidate.segmentId.localeCompare(current.segmentId) < 0 ||
                (candidate.segmentId === current.segmentId &&
                    candidate.parameter < current.parameter)))
    );
}

function collectReferencedNodeIds(network: RoadNetwork): readonly string[] {
    return [
        ...new Set(
            Object.values(network.segments).flatMap((segment) => [
                segment.startNodeId,
                segment.endNodeId,
            ]),
        ),
    ].sort((first, second) => first.localeCompare(second));
}
