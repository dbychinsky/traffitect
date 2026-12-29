import { createRoadCrosswalkId } from '#/roads/markings/crosswalkIds';
import {
    buildRoadCrosswalks,
    createSegmentRoadCrosswalk,
    type BuildCrosswalksOptions,
    type RoadCrosswalk,
} from '#/roads/markings/crosswalkMarkings';
import {
    getSegmentCrosswalkMarkings,
    getCrosswalkMarkingOverride,
    type RoadMarkingConfigurationNetwork,
} from '#/roads/markings/roadMarkingConfiguration';
import type { SegmentCrosswalkMarking } from '#/roads/markings/roadMarkingConfiguration';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import {
    createCurvedRoadPath,
    type RoadRenderSection,
} from '#/roads/roadGeometry';
import { resolveRoadSegmentPoints, type RoadSegment } from '#/roads/network';
import { isHighwayProfile, type RoadPoint } from '#/roads/model';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

/**
 * Resolves generated crosswalks together with persistent player overrides.
 *
 * Automatic generation remains the source of geometry and regional
 * presentation constraints. A custom override uses that same eligible layout,
 * while a disabled override suppresses its effective result.
 */
export function resolveRoadCrosswalks(
    network: RoadMarkingConfigurationNetwork,
    layout: RoadRenderLayout,
    laneGraph: LaneGraph,
    options: BuildCrosswalksOptions,
): readonly RoadCrosswalk[] {
    const junctionCrosswalks = buildRoadCrosswalks(
        layout,
        laneGraph,
        options,
    ).filter(
        (crosswalk) =>
            getCrosswalkMarkingOverride(network, crosswalk.approach)?.mode !==
            'disabled',
    );
    const segmentCrosswalks = buildSegmentCrosswalks(
        network,
        layout,
        getSegmentCrosswalkMarkings(network),
        options,
    );

    return Object.freeze(
        [...junctionCrosswalks, ...segmentCrosswalks].sort((first, second) =>
            first.id.localeCompare(second.id),
        ),
    );
}

/**
 * Returns the valid automatically generated crosswalk for an approach.
 */
export function findEligibleRoadCrosswalk(
    layout: RoadRenderLayout,
    laneGraph: LaneGraph,
    options: BuildCrosswalksOptions,
    approach: { readonly nodeId: string; readonly segmentId: string },
): RoadCrosswalk | null {
    const crosswalkId: string = createRoadCrosswalkId(approach);

    return (
        buildRoadCrosswalks(layout, laneGraph, options).find(
            (crosswalk) => crosswalk.id === crosswalkId,
        ) ?? null
    );
}

/**
 * Resolves one candidate segment placement through the same validation path as
 * persisted segment crosswalks.
 */
export function findEligibleSegmentCrosswalk(
    network: RoadMarkingConfigurationNetwork,
    layout: RoadRenderLayout,
    segmentId: string,
    distanceAlongSegment: number,
    options: BuildCrosswalksOptions,
    ignoredSegmentCrosswalkId?: string,
): RoadCrosswalk | null {
    const candidate: SegmentCrosswalkMarking = {
        distanceAlongSegment,
        id: 'crosswalk:segment:preview',
        segmentId,
    };
    const placements: readonly SegmentCrosswalkMarking[] = [
        ...getSegmentCrosswalkMarkings(network).filter(
            (placement) =>
                placement.id !== candidate.id &&
                placement.id !== ignoredSegmentCrosswalkId,
        ),
        candidate,
    ];
    return (
        buildSegmentCrosswalks(network, layout, placements, options).find(
            (crosswalk) => crosswalk.id === candidate.id,
        ) ?? null
    );
}

function buildSegmentCrosswalks(
    network: RoadMarkingConfigurationNetwork,
    layout: RoadRenderLayout,
    placements: ReturnType<typeof getSegmentCrosswalkMarkings>,
    options: BuildCrosswalksOptions,
): readonly RoadCrosswalk[] {
    if (options.roadsideTreatment !== 'sidewalk') {
        return [];
    }

    const sectionsById: ReadonlyMap<string, RoadRenderSection> = new Map(
        layout.sections.map((section) => [section.id, section]),
    );
    const crosswalks: RoadCrosswalk[] = [];

    for (const placement of placements) {
        const segment: RoadSegment | undefined = network.segments.find(
            (candidate) => candidate.id === placement.segmentId,
        );
        const section: RoadRenderSection | undefined = sectionsById.get(
            placement.segmentId,
        );
        if (
            segment === undefined ||
            section === undefined ||
            isHighwayProfile(segment.profile)
        ) {
            continue;
        }

        const endpoints = resolveRoadSegmentPoints(network, segment);
        if (endpoints === null) {
            continue;
        }
        const path = createSegmentPath(segment, endpoints);
        const pathLength = calculateRoadPathLength(path);
        const crossingDepth = options.standard.crosswalk.crossingDepth;
        const sectionStartDistance = distanceToPathPoint(
            path,
            section.startPoint,
        );
        const sectionEndDistance = distanceToPathPoint(path, section.endPoint);
        const distance = placement.distanceAlongSegment;

        if (
            distance < sectionStartDistance + crossingDepth / 2 ||
            distance > sectionEndDistance - crossingDepth / 2 ||
            distance > pathLength - crossingDepth / 2
        ) {
            continue;
        }

        const crosswalk = createSegmentRoadCrosswalk(
            placement.id,
            segment.id,
            segment.profile,
            path,
            distance,
            options.standard,
        );
        if (
            crosswalk === null ||
            overlapsJunction(crosswalk.crossingPolygon, layout) ||
            crosswalks.some((candidate) =>
                polygonsOverlap(
                    candidate.crossingPolygon,
                    crosswalk.crossingPolygon,
                ),
            )
        ) {
            continue;
        }
        crosswalks.push(crosswalk);
    }

    return crosswalks;
}

/**
 * Returns the centre path of a segment from its start node to its end node.
 */
export function createSegmentPath(
    segment: RoadSegment,
    endpoints: readonly [RoadPoint, RoadPoint],
): readonly RoadPoint[] {
    return segment.controlPoint === undefined
        ? endpoints
        : createCurvedRoadPath([
              endpoints[0],
              segment.controlPoint,
              endpoints[1],
          ]);
}

/**
 * Returns the distance along a path to the projection of a point onto it.
 */
export function distanceToPathPoint(
    path: readonly RoadPoint[],
    point: RoadPoint,
): number {
    let bestDistance = 0;
    let bestError = Number.POSITIVE_INFINITY;
    let travelled = 0;
    for (let index = 0; index < path.length - 1; index += 1) {
        const start = path[index];
        const end = path[index + 1];
        const dx = end.x - start.x;
        const dz = end.z - start.z;
        const lengthSquared = dx * dx + dz * dz;
        const length = Math.sqrt(lengthSquared);
        const progress =
            lengthSquared === 0
                ? 0
                : Math.max(
                      0,
                      Math.min(
                          1,
                          ((point.x - start.x) * dx +
                              (point.z - start.z) * dz) /
                              lengthSquared,
                      ),
                  );
        const projected = {
            x: start.x + dx * progress,
            z: start.z + dz * progress,
        };
        const error = Math.hypot(point.x - projected.x, point.z - projected.z);
        if (error < bestError) {
            bestError = error;
            bestDistance = travelled + length * progress;
        }
        travelled += length;
    }
    return bestDistance;
}

function overlapsJunction(
    polygon: readonly RoadPoint[],
    layout: RoadRenderLayout,
): boolean {
    return layout.junctions.some(
        (junction) =>
            junction.pathPoints === null &&
            polygonsOverlap(polygon, junction.points),
    );
}

function polygonsOverlap(
    first: readonly RoadPoint[],
    second: readonly RoadPoint[],
): boolean {
    return (
        first.some((point) => isPointInside(point, second)) ||
        second.some((point) => isPointInside(point, first))
    );
}

function isPointInside(
    point: RoadPoint,
    polygon: readonly RoadPoint[],
): boolean {
    let inside = false;
    for (
        let index = 0, previous = polygon.length - 1;
        index < polygon.length;
        previous = index++
    ) {
        const current = polygon[index];
        const previousPoint = polygon[previous];
        if (
            current.z > point.z !== previousPoint.z > point.z &&
            point.x <
                ((previousPoint.x - current.x) * (point.z - current.z)) /
                    (previousPoint.z - current.z) +
                    current.x
        ) {
            inside = !inside;
        }
    }
    return inside;
}
