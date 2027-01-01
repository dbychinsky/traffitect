import type { BufferGeometry } from 'three';
import { getRoadProfileLaneCount, type RoadPoint } from '#/roads/model';
import type {
    RoadJunctionPolygon,
    RoadRenderLayout,
    RoadRenderSection,
} from '#/roads/roadGeometry';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import {
    createDirectionCapGeometry,
    createDirectionStripGeometry,
    createJoinDirectionStripGeometry,
    createPolygonGeometry,
    ROAD_ELEVATION,
    ROAD_FLOW_OVERLAY_RENDER_ORDER,
    ROAD_JUNCTION_FLOW_OVERLAY_RENDER_ORDER,
} from '#/scene/roads/roadRenderGeometry';
import { createRoadDirectionId } from '#/traffic/analytics/directionFlow';
import type { LaneDirection } from '#/traffic/lanes/laneGraph';

const DIRECTIONS: readonly LaneDirection[] = ['forward', 'backward'];

/**
 * Describes one tinted surface and the element that decides its colour.
 */
export interface TrafficFlowPatch {
    readonly key: string;
    readonly geometry: BufferGeometry;
    readonly renderOrder: number;
    readonly source: {
        readonly kind: 'direction' | 'intersection';
        readonly id: string;
    };
}

/**
 * Covers all pavement of a road network with tinted surfaces.
 *
 * Rounded road ends and joins of two roads continue the colours of their roads,
 * because no statistics exist for them. An intersection has its own colour.
 */
export function createTrafficFlowPatches(
    layout: RoadRenderLayout,
): readonly TrafficFlowPatch[] {
    return [
        ...layout.sections.flatMap(createSectionPatches),
        ...layout.junctions.flatMap((junction) =>
            junction.pathPoints === null
                ? [
                      {
                          geometry: createPolygonGeometry(
                              junction.points,
                              ROAD_ELEVATION,
                          ),
                          key: `junction:${junction.nodeId}`,
                          renderOrder: ROAD_JUNCTION_FLOW_OVERLAY_RENDER_ORDER,
                          source: {
                              id: junction.nodeId,
                              kind: 'intersection' as const,
                          },
                      },
                  ]
                : createJoinPatches(junction, layout.sections),
        ),
    ];
}

/**
 * Releases the geometry of replaced patches.
 */
export function disposeTrafficFlowPatches(
    patches: readonly TrafficFlowPatch[],
): void {
    patches.forEach(({ geometry }) => geometry.dispose());
}

function createSectionPatches(
    section: RoadRenderSection,
): readonly TrafficFlowPatch[] {
    const { hasEndCap, hasStartCap, pathPoints, profile } = section;

    return getDirections(section).flatMap((direction) => {
        const id: string = createRoadDirectionId(section.id, direction);
        const createPatch = (
            part: string,
            geometry: BufferGeometry,
        ): TrafficFlowPatch => ({
            geometry,
            key: `${id}:${part}`,
            renderOrder: ROAD_FLOW_OVERLAY_RENDER_ORDER,
            source: { id, kind: 'direction' },
        });
        const createCap = (endpoint: 'end' | 'start'): TrafficFlowPatch =>
            createPatch(
                endpoint,
                createDirectionCapGeometry(
                    pathPoints,
                    profile,
                    direction,
                    endpoint,
                    ROAD_ELEVATION,
                ),
            );

        return [
            createPatch(
                'road',
                createDirectionStripGeometry(
                    pathPoints,
                    profile,
                    direction,
                    ROAD_ELEVATION,
                ),
            ),
            ...(hasStartCap ? [createCap('start')] : []),
            ...(hasEndCap ? [createCap('end')] : []),
        ];
    });
}

function createJoinPatches(
    junction: RoadJunctionPolygon,
    sections: readonly RoadRenderSection[],
): readonly TrafficFlowPatch[] {
    const { nodeId, pathPoints, pathProfiles, transition } = junction;
    if (pathPoints === null || pathProfiles === null) return [];

    return (['start', 'end'] as const).flatMap((half) => {
        const joined = findJoinedSection(
            half === 'start'
                ? pathPoints[0]
                : pathPoints[pathPoints.length - 1],
            sections,
        );
        if (joined === null) return [];

        // The join path enters from the first road and leaves on the second.
        const isAlongPath: boolean =
            (half === 'start') === (joined.endpoint === 'end');

        return getDirections(joined.section).map((direction) => ({
            geometry: createJoinDirectionStripGeometry(
                pathPoints,
                pathProfiles,
                transition,
                isAlongPath === (direction === 'forward')
                    ? 'forward'
                    : 'backward',
                half,
                ROAD_ELEVATION,
            ),
            key: `join:${nodeId}:${half}:${direction}`,
            renderOrder: ROAD_JUNCTION_FLOW_OVERLAY_RENDER_ORDER,
            source: {
                id: createRoadDirectionId(joined.section.id, direction),
                kind: 'direction' as const,
            },
        }));
    });
}

/**
 * Finds the trimmed road end that touches one end of a join.
 */
function findJoinedSection(
    point: RoadPoint,
    sections: readonly RoadRenderSection[],
): {
    readonly endpoint: 'end' | 'start';
    readonly section: RoadRenderSection;
} | null {
    let closest: ReturnType<typeof findJoinedSection> = null;
    let closestDistance: number = Infinity;
    for (const section of sections) {
        for (const endpoint of ['start', 'end'] as const) {
            const [isJoined, sectionPoint] =
                endpoint === 'start'
                    ? [section.hasStartCurvedJunction, section.startPoint]
                    : [section.hasEndCurvedJunction, section.endPoint];
            const distance: number = calculateDistance(point, sectionPoint);
            if (isJoined && distance < closestDistance) {
                closest = { endpoint, section };
                closestDistance = distance;
            }
        }
    }

    return closest;
}

function getDirections({
    profile,
}: RoadRenderSection): readonly LaneDirection[] {
    return DIRECTIONS.filter(
        (direction) => getRoadProfileLaneCount(profile, direction) > 0,
    );
}
