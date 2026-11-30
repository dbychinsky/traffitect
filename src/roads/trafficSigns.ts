import type { RoadNode, RoadNetwork, RoadSegment } from '#/roads/network';
import type { ApproachControl } from '#/roads/markings/roadMarkingConfiguration';
import {
    isOneWayRoadProfile,
    type RoadNodeId,
    type RoadPoint,
    type RoadSegmentId,
} from '#/roads/model';

/**
 * Identifies the semantic traffic signs supported by the current milestone.
 */
export type TrafficSignType = 'stop' | 'yield';

/**
 * Identifies one traffic sign in the map domain.
 */
export type TrafficSignId = string;

/**
 * Identifies the road approach controlled by a traffic sign.
 */
export interface TrafficSignApproach {
    readonly nodeId: RoadNodeId;
    readonly segmentId: RoadSegmentId;
}

/**
 * Stores the semantic sign and its stable placement in the road network.
 *
 * The segment and node identify an entire incoming road approach rather than a
 * single lane.
 */
export interface TrafficSign extends TrafficSignApproach {
    readonly headingRadians: number;
    readonly id: TrafficSignId;
    readonly position: RoadPoint;
    readonly type: TrafficSignType;
}

/**
 * Describes the network fields needed by traffic-sign domain operations.
 */
export interface TrafficSignNetwork {
    readonly nodes: readonly RoadNode[];
    readonly segments: readonly RoadSegment[];
    readonly trafficSigns?: readonly TrafficSign[];
    readonly markingConfiguration?: {
        readonly approachControls?: readonly ApproachControl[];
    };
}

/**
 * Reports a traffic-sign mutation or its validation error.
 */
export type TrafficSignMutationResult =
    | {
          readonly network: RoadNetwork;
          readonly sign: TrafficSign;
          readonly success: true;
      }
    | {
          readonly error: 'invalid-approach';
          readonly success: false;
      };

/**
 * Returns all signs stored in a network, including compatibility networks from
 * before traffic signs were introduced.
 */
export function getTrafficSigns(
    network: TrafficSignNetwork,
): readonly TrafficSign[] {
    return network.trafficSigns ?? [];
}

/**
 * Creates the deterministic identity shared by both sign types on one approach.
 */
export function createTrafficSignId(
    approach: TrafficSignApproach,
): TrafficSignId {
    return `traffic-sign:${approach.nodeId}:${approach.segmentId}`;
}

/**
 * Returns the sign controlling one exact approach, if present.
 */
export function getTrafficSignForApproach(
    network: TrafficSignNetwork,
    approach: TrafficSignApproach,
): TrafficSign | null {
    return (
        getTrafficSigns(network).find(
            (sign) =>
                sign.nodeId === approach.nodeId &&
                sign.segmentId === approach.segmentId,
        ) ?? null
    );
}

/**
 * Returns the sign control applied to an approach, or null when uncontrolled.
 */
export function getTrafficSignControl(
    network: TrafficSignNetwork,
    approach: TrafficSignApproach,
): TrafficSignType | null {
    const controls: readonly ApproachControl[] | undefined =
        network.markingConfiguration?.approachControls;
    if (controls !== undefined) {
        return (
            controls.find(
                (control) =>
                    control.nodeId === approach.nodeId &&
                    control.segmentId === approach.segmentId,
            )?.control ?? null
        );
    }
    return getTrafficSignForApproach(network, approach)?.type ?? null;
}

/**
 * Adds a sign or replaces the existing sign on the same approach.
 */
export function setTrafficSign(
    network: RoadNetwork,
    sign: TrafficSign,
): TrafficSignMutationResult {
    if (!isValidTrafficSignApproach(network, sign)) {
        return { error: 'invalid-approach', success: false };
    }

    const normalizedSign: TrafficSign = Object.freeze({
        ...sign,
        id: createTrafficSignId(sign),
    });
    const signs: readonly TrafficSign[] = [
        ...getTrafficSigns(network).filter(
            (existingSign) =>
                existingSign.nodeId !== sign.nodeId ||
                existingSign.segmentId !== sign.segmentId,
        ),
        normalizedSign,
    ];

    return {
        network: {
            ...network,
            trafficSigns: Object.freeze(signs),
        },
        sign: normalizedSign,
        success: true,
    };
}

/**
 * Removes a sign from an exact approach without affecting other approaches.
 */
export function removeTrafficSign(
    network: RoadNetwork,
    approach: TrafficSignApproach,
): RoadNetwork {
    const signs: readonly TrafficSign[] = getTrafficSigns(network).filter(
        (sign) =>
            sign.nodeId !== approach.nodeId ||
            sign.segmentId !== approach.segmentId,
    );

    return {
        ...network,
        trafficSigns: Object.freeze(signs),
    };
}

/**
 * Removes signs whose node or segment no longer exists after road editing.
 */
export function pruneTrafficSigns(
    network: TrafficSignNetwork,
): readonly TrafficSign[] {
    const nodesById: ReadonlyMap<RoadNodeId, RoadNode> = new Map(
        network.nodes.map((node) => [node.id, node]),
    );
    const segmentsById: ReadonlyMap<RoadSegmentId, RoadSegment> = new Map(
        network.segments.map((segment) => [segment.id, segment]),
    );
    const seenApproaches: Set<string> = new Set();

    return getTrafficSigns(network).filter((sign) => {
        const key: string = createTrafficSignId(sign);
        const isValid: boolean =
            !seenApproaches.has(key) &&
            isValidTrafficSignApproach(
                {
                    ...network,
                    nodes: [...nodesById.values()],
                    segments: [...segmentsById.values()],
                },
                sign,
            );

        if (isValid) {
            seenApproaches.add(key);
        }

        return isValid;
    });
}

/**
 * Returns whether a sign targets an existing incoming road approach.
 */
export function isValidTrafficSignApproach(
    network: TrafficSignNetwork,
    approach: TrafficSignApproach,
): boolean {
    const node: RoadNode | undefined = network.nodes.find(
        (candidate) => candidate.id === approach.nodeId,
    );
    const segment: RoadSegment | undefined = network.segments.find(
        (candidate) => candidate.id === approach.segmentId,
    );

    if (node === undefined || segment === undefined) {
        return false;
    }

    return isIncomingSegmentAtNode(segment, node.id);
}

function isIncomingSegmentAtNode(
    segment: RoadSegment,
    nodeId: RoadNodeId,
): boolean {
    if (isOneWayRoadProfile(segment.profile)) {
        return segment.endNodeId === nodeId;
    }

    return segment.startNodeId === nodeId || segment.endNodeId === nodeId;
}
