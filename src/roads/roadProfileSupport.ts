import { isAsymmetricRoadProfile, type RoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import type {
    RoadJunctionPolygon,
    RoadRenderLayout,
    RoadRenderSection,
} from '#/roads/roadGeometryTypes';
import { calculateNodeDegrees } from '#/roads/roadJunctionGeometry';
import { validateProfileRoadStrip } from '#/roads/roadStripValidation';

/**
 * Names the reasons why a road network cannot represent an asymmetric profile.
 *
 * - `unsupported-profile-transition`: two roads of different profiles meet at
 *   a node where only two roads meet. Smooth transitions between unequal
 *   profiles are not implemented for asymmetric profiles.
 * - `invalid-road-strip`: the pavement strip of a road or road join is
 *   degenerate, inverted or self-intersecting.
 * - `invalid-junction`: a junction of several roads has no pavement contour or
 *   no opening for one of its roads.
 */
export type RoadProfileSupportIssueReason =
    | 'invalid-junction'
    | 'invalid-road-strip'
    | 'unsupported-profile-transition';

/**
 * Describes one place where a network cannot represent its asymmetric
 * profiles safely.
 */
export interface RoadProfileSupportIssue {
    readonly reason: RoadProfileSupportIssueReason;
    readonly message: string;
    readonly nodeId: string | null;
    readonly segmentId: string | null;
}

/**
 * Returns whether any segment of a network has an asymmetric profile.
 */
export function hasAsymmetricRoadProfile(network: RoadNetwork): boolean {
    return network.segments.some((segment) =>
        isAsymmetricRoadProfile(segment.profile),
    );
}

/**
 * Finds the places where a network has geometry that its asymmetric profiles
 * cannot represent.
 *
 * A network without asymmetric profiles has no issues, so existing networks
 * keep their behaviour. The result is empty when the network is supported.
 */
export function findRoadProfileSupportIssues(
    network: RoadNetwork,
): readonly RoadProfileSupportIssue[] {
    if (!hasAsymmetricRoadProfile(network)) {
        return [];
    }

    const layout: RoadRenderLayout = createRoadRenderLayout(network);
    const nodeDegrees: ReadonlyMap<string, number> =
        calculateNodeDegrees(network);

    return [
        ...layout.sections.flatMap(findSectionIssues),
        ...layout.junctions.flatMap((junction) =>
            findJunctionIssues(
                junction,
                nodeDegrees.get(junction.nodeId) ?? 0,
                network,
            ),
        ),
        ...findMissingJunctionIssues(layout, nodeDegrees, network),
    ];
}

function findSectionIssues(
    section: RoadRenderSection,
): readonly RoadProfileSupportIssue[] {
    if (!isAsymmetricRoadProfile(section.profile)) {
        return [];
    }

    const validation = validateProfileRoadStrip(
        section.pathPoints,
        section.profile,
    );

    return validation.valid
        ? []
        : [
              {
                  reason: 'invalid-road-strip',
                  message: `Road '${section.id}' has an invalid pavement strip: ${validation.reason}.`,
                  nodeId: null,
                  segmentId: section.id,
              },
          ];
}

function findJunctionIssues(
    junction: RoadJunctionPolygon,
    degree: number,
    network: RoadNetwork,
): readonly RoadProfileSupportIssue[] {
    if (junction.pathPoints !== null && junction.pathProfiles !== null) {
        return findRoadJoinIssues(junction, junction.pathProfiles);
    }

    if (degree < 3 || !touchesAsymmetricProfile(network, junction.nodeId)) {
        return [];
    }

    const openingCount: number = junction.boundarySegments.filter(
        (segment) => segment.kind === 'line' && segment.isRoadOpening,
    ).length;

    return junction.points.length >= 3 &&
        !junction.isCompact &&
        openingCount === degree
        ? []
        : [
              {
                  reason: 'invalid-junction',
                  message: `Junction '${junction.nodeId}' has no pavement contour with an opening for each of its ${degree} roads.`,
                  nodeId: junction.nodeId,
                  segmentId: null,
              },
          ];
}

function findRoadJoinIssues(
    junction: RoadJunctionPolygon,
    pathProfiles: readonly [RoadProfile, RoadProfile],
): readonly RoadProfileSupportIssue[] {
    if (!pathProfiles.some(isAsymmetricRoadProfile)) {
        return [];
    }

    if (pathProfiles[0] !== pathProfiles[1]) {
        return [
            {
                reason: 'unsupported-profile-transition',
                message: `Node '${junction.nodeId}' joins '${pathProfiles[0]}' to '${pathProfiles[1]}'. Transitions between unequal profiles are not supported for asymmetric profiles.`,
                nodeId: junction.nodeId,
                segmentId: null,
            },
        ];
    }

    const validation = validateProfileRoadStrip(
        junction.pathPoints ?? [],
        pathProfiles[0],
    );

    return validation.valid
        ? []
        : [
              {
                  reason: 'invalid-road-strip',
                  message: `The road join at node '${junction.nodeId}' has an invalid pavement strip: ${validation.reason}.`,
                  nodeId: junction.nodeId,
                  segmentId: null,
              },
          ];
}

/**
 * Reports junctions of several roads that the layout could not create at all.
 */
function findMissingJunctionIssues(
    layout: RoadRenderLayout,
    nodeDegrees: ReadonlyMap<string, number>,
    network: RoadNetwork,
): readonly RoadProfileSupportIssue[] {
    const junctionNodeIds: ReadonlySet<string> = new Set(
        layout.junctions.map((junction) => junction.nodeId),
    );

    return network.nodes.flatMap((node) =>
        (nodeDegrees.get(node.id) ?? 0) >= 3 &&
        !junctionNodeIds.has(node.id) &&
        touchesAsymmetricProfile(network, node.id)
            ? [
                  {
                      reason: 'invalid-junction' as const,
                      message: `Junction '${node.id}' has no pavement contour.`,
                      nodeId: node.id,
                      segmentId: null,
                  },
              ]
            : [],
    );
}

/**
 * Returns whether the segment has an asymmetric profile.
 */
export function isAsymmetricSegment(
    network: RoadNetwork,
    segmentId: string,
): boolean {
    return network.segments.some(
        (segment) =>
            segment.id === segmentId &&
            isAsymmetricRoadProfile(segment.profile),
    );
}

/**
 * Returns whether at least one road that meets at the node has an asymmetric
 * profile.
 */
export function nodeTouchesAsymmetricRoad(
    network: RoadNetwork,
    nodeId: string,
): boolean {
    return touchesAsymmetricProfile(network, nodeId);
}

/**
 * Returns the nodes that have an enabled traffic signal controller and an
 * asymmetric road.
 *
 * Signal heads and poles are placed from the balanced pavement edge, so the
 * combination is rejected until the signal integration checkpoint.
 */
export function findSignalizedAsymmetricNodeIds(
    network: RoadNetwork,
): readonly string[] {
    return (network.trafficSignalControllers ?? [])
        .filter(
            (controller) =>
                controller.enabled &&
                touchesAsymmetricProfile(network, controller.nodeId),
        )
        .map((controller) => controller.nodeId);
}

function touchesAsymmetricProfile(
    network: RoadNetwork,
    nodeId: string,
): boolean {
    return network.segments.some(
        (segment) =>
            (segment.startNodeId === nodeId || segment.endNodeId === nodeId) &&
            isAsymmetricRoadProfile(segment.profile),
    );
}
