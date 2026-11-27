import type { RoadNetwork, RoadSegment, RoadNode } from '#/roads/network';
import type { RoadPoint, RoadSegmentId } from '#/roads/model';
import {
    createRoadCrosswalkId,
    type CrosswalkApproach,
} from '#/roads/markings/crosswalkMarkings';
import {
    calculateRoadDistanceAtProgress,
    calculateRoadSegmentPathLength,
} from '#/roads/roadNetworkPathGeometry';

/**
 * Selects how a road marking is resolved for its logical owner.
 *
 * Automatic is represented by an absent override in persisted network data.
 */
export type RoadMarkingMode = 'automatic' | 'custom' | 'disabled';

/**
 * Stores a user override for a crosswalk owned by a junction road mouth.
 */
export interface CrosswalkMarkingOverride extends CrosswalkApproach {
    readonly mode: Exclude<RoadMarkingMode, 'automatic'>;
}

/**
 * Stores a manually placed crosswalk along a road segment.
 *
 * The distance is measured along the segment path from its start node.
 */
export interface SegmentCrosswalkMarking {
    readonly distanceAlongSegment: number;
    readonly id: string;
    readonly segmentId: RoadSegmentId;
}

/**
 * Stores semantic player-controlled road-marking overrides.
 *
 * Geometry, stripe dimensions, and world positions are resolved from the
 * current network and regional standard rather than persisted here.
 */
export interface RoadMarkingConfiguration {
    readonly crosswalks: readonly CrosswalkMarkingOverride[];
    readonly segmentCrosswalks?: readonly SegmentCrosswalkMarking[];
}

/**
 * Exposes the network fields owned by road-marking configuration.
 */
export interface RoadMarkingConfigurationNetwork {
    readonly markingConfiguration?: RoadMarkingConfiguration;
    readonly nodes: readonly RoadNode[];
    readonly segments: readonly RoadSegment[];
}

const EMPTY_CROSSWALK_OVERRIDES: readonly CrosswalkMarkingOverride[] =
    Object.freeze([]);

/**
 * Returns all explicitly configured crosswalks in a network.
 *
 * A missing configuration is backward compatible and means automatic
 * resolution for every approach.
 */
export function getCrosswalkMarkingOverrides(
    network: RoadMarkingConfigurationNetwork,
): readonly CrosswalkMarkingOverride[] {
    return (
        network.markingConfiguration?.crosswalks ?? EMPTY_CROSSWALK_OVERRIDES
    );
}

/**
 * Returns manually placed segment crosswalks, keeping old network files valid.
 */
export function getSegmentCrosswalkMarkings(
    network: RoadMarkingConfigurationNetwork,
): readonly SegmentCrosswalkMarking[] {
    return network.markingConfiguration?.segmentCrosswalks ?? [];
}

/**
 * Returns the explicit crosswalk override for an approach, if one exists.
 */
export function getCrosswalkMarkingOverride(
    network: RoadMarkingConfigurationNetwork,
    approach: CrosswalkApproach,
): CrosswalkMarkingOverride | null {
    return (
        getCrosswalkMarkingOverrides(network).find(
            (override) =>
                override.nodeId === approach.nodeId &&
                override.segmentId === approach.segmentId,
        ) ?? null
    );
}

/**
 * Stores a custom or disabled crosswalk override for one existing road mouth.
 */
export function setCrosswalkMarkingOverride(
    network: RoadNetwork,
    approach: CrosswalkApproach,
    mode: Exclude<RoadMarkingMode, 'automatic'>,
): RoadNetwork | null {
    if (!isValidCrosswalkOwner(network, approach)) {
        return null;
    }

    const override: CrosswalkMarkingOverride = Object.freeze({
        mode,
        nodeId: approach.nodeId,
        segmentId: approach.segmentId,
    });
    const overrides: readonly CrosswalkMarkingOverride[] = [
        ...getCrosswalkMarkingOverrides(network).filter(
            (candidate) =>
                candidate.nodeId !== approach.nodeId ||
                candidate.segmentId !== approach.segmentId,
        ),
        override,
    ].sort(compareCrosswalkOverrides);

    return createNetworkWithCrosswalkOverrides(network, overrides);
}

/**
 * Restores automatic crosswalk behavior by removing an explicit override.
 */
export function removeCrosswalkMarkingOverride(
    network: RoadNetwork,
    approach: CrosswalkApproach,
): RoadNetwork {
    const overrides: readonly CrosswalkMarkingOverride[] =
        getCrosswalkMarkingOverrides(network).filter(
            (override) =>
                override.nodeId !== approach.nodeId ||
                override.segmentId !== approach.segmentId,
        );

    return createNetworkWithCrosswalkOverrides(network, overrides);
}

/**
 * Adds or moves one segment crosswalk without modifying the road topology.
 */
export function setSegmentCrosswalkMarking(
    network: RoadNetwork,
    segmentId: RoadSegmentId,
    distanceAlongSegment: number,
    existingId?: string,
): RoadNetwork | null {
    if (
        !network.segments.some((segment) => segment.id === segmentId) ||
        !Number.isFinite(distanceAlongSegment) ||
        distanceAlongSegment < 0
    ) {
        return null;
    }

    const current: readonly SegmentCrosswalkMarking[] =
        getSegmentCrosswalkMarkings(network);
    const id: string =
        existingId ??
        createNextSegmentCrosswalkId(
            segmentId,
            current.map((crosswalk) => crosswalk.id),
        );
    const placement: SegmentCrosswalkMarking = Object.freeze({
        distanceAlongSegment,
        id,
        segmentId,
    });
    const next: readonly SegmentCrosswalkMarking[] = [
        ...current.filter(
            (crosswalk) =>
                crosswalk.id !== id &&
                !(
                    crosswalk.segmentId === segmentId &&
                    Math.abs(
                        crosswalk.distanceAlongSegment - distanceAlongSegment,
                    ) < 0.000001
                ),
        ),
        placement,
    ].sort(compareSegmentCrosswalks);

    return createNetworkWithMarkingConfiguration(network, {
        crosswalks: getCrosswalkMarkingOverrides(network),
        segmentCrosswalks: next,
    });
}

/**
 * Removes one manually placed segment crossing by its stable semantic ID.
 */
export function removeSegmentCrosswalkMarking(
    network: RoadNetwork,
    id: string,
): RoadNetwork {
    return createNetworkWithMarkingConfiguration(network, {
        crosswalks: getCrosswalkMarkingOverrides(network),
        segmentCrosswalks: getSegmentCrosswalkMarkings(network).filter(
            (crosswalk) => crosswalk.id !== id,
        ),
    });
}

/**
 * Removes crosswalk overrides whose semantic road-mouth owner no longer exists.
 */
export function pruneRoadMarkingConfiguration(
    network: RoadMarkingConfigurationNetwork,
): RoadMarkingConfiguration | undefined {
    const overrides: readonly CrosswalkMarkingOverride[] =
        getCrosswalkMarkingOverrides(network)
            .filter((override) => isValidCrosswalkOwner(network, override))
            .filter(
                (override, index, candidates) =>
                    candidates.findIndex(
                        (candidate) =>
                            createRoadCrosswalkId(candidate) ===
                            createRoadCrosswalkId(override),
                    ) === index,
            )
            .sort(compareCrosswalkOverrides);

    const segmentCrosswalks: readonly SegmentCrosswalkMarking[] =
        getSegmentCrosswalkMarkings(network)
            .filter(
                (crosswalk, index, candidates) =>
                    Number.isFinite(crosswalk.distanceAlongSegment) &&
                    crosswalk.distanceAlongSegment >= 0 &&
                    network.segments.some(
                        (segment) => segment.id === crosswalk.segmentId,
                    ) &&
                    candidates.findIndex(
                        (candidate) => candidate.id === crosswalk.id,
                    ) === index,
            )
            .sort(compareSegmentCrosswalks);

    return overrides.length === 0 && segmentCrosswalks.length === 0
        ? undefined
        : Object.freeze({
              crosswalks: Object.freeze(overrides),
              ...(segmentCrosswalks.length === 0
                  ? {}
                  : { segmentCrosswalks: Object.freeze(segmentCrosswalks) }),
          });
}

/**
 * Migrates crosswalk overrides to the replacement segment retaining each
 * original endpoint after a segment split.
 */
export function remapCrosswalkOverridesForSplitSegment(
    configuration: RoadMarkingConfiguration | undefined,
    originalSegment: RoadSegment,
    replacementSegments: readonly RoadSegment[],
): RoadMarkingConfiguration | undefined {
    const firstReplacement: RoadSegment | undefined = replacementSegments[0];
    const lastReplacement: RoadSegment | undefined = replacementSegments.at(-1);

    if (
        configuration === undefined ||
        firstReplacement === undefined ||
        lastReplacement === undefined
    ) {
        return configuration;
    }

    const overrides: readonly CrosswalkMarkingOverride[] =
        configuration.crosswalks.map((override) => {
            const replacementSegment: RoadSegment | null =
                override.segmentId !== originalSegment.id
                    ? null
                    : override.nodeId === originalSegment.startNodeId
                      ? firstReplacement
                      : override.nodeId === originalSegment.endNodeId
                        ? lastReplacement
                        : null;

            return replacementSegment === null
                ? override
                : Object.freeze({
                      ...override,
                      segmentId: replacementSegment.id,
                  });
        });

    return Object.freeze({
        ...configuration,
        crosswalks: Object.freeze(
            [...overrides].sort(compareCrosswalkOverrides),
        ),
    });
}

/**
 * Migrates segment crossings to split pieces using physical path lengths.
 */
export function remapSegmentCrosswalksForSplitSegment(
    configuration: RoadMarkingConfiguration | undefined,
    originalSegment: RoadSegment,
    replacementSegments: readonly RoadSegment[],
    nodes: readonly RoadNode[],
): RoadMarkingConfiguration | undefined {
    if (
        configuration === undefined ||
        replacementSegments.length === 0 ||
        configuration.segmentCrosswalks === undefined
    ) {
        return configuration;
    }

    const originalPoints = getSegmentPoints(nodes, originalSegment);
    if (originalPoints === null) {
        return configuration;
    }
    const replacementLengths = replacementSegments.map((segment) => {
        const points = getSegmentPoints(nodes, segment);
        return points === null
            ? 0
            : calculateRoadSegmentPathLength(segment, points);
    });
    const segmentCrosswalks: readonly SegmentCrosswalkMarking[] =
        configuration.segmentCrosswalks.flatMap((crosswalk) => {
            if (crosswalk.segmentId !== originalSegment.id) {
                return [crosswalk];
            }

            const distance = Math.min(
                Math.max(crosswalk.distanceAlongSegment, 0),
                calculateRoadSegmentPathLength(originalSegment, originalPoints),
            );
            let travelled = 0;
            let replacementIndex = replacementLengths.length - 1;

            for (let index = 0; index < replacementLengths.length; index += 1) {
                const length = replacementLengths[index];
                if (
                    distance <= travelled + length ||
                    index === replacementLengths.length - 1
                ) {
                    replacementIndex = index;
                    break;
                }
                travelled += length;
            }

            const replacement = replacementSegments[replacementIndex];
            return replacement === undefined
                ? []
                : [
                      Object.freeze({
                          ...crosswalk,
                          distanceAlongSegment: Math.max(
                              0,
                              distance - travelled,
                          ),
                          segmentId: replacement.id,
                      }),
                  ];
        });

    return Object.freeze({
        ...configuration,
        segmentCrosswalks: Object.freeze(
            [...segmentCrosswalks].sort(compareSegmentCrosswalks),
        ),
    });
}

/**
 * Retains segment crossings that remain on a partially removed segment and
 * translates their distance to the retained path origin.
 */
export function remapSegmentCrosswalksForRetainedSegment(
    configuration: RoadMarkingConfiguration | undefined,
    originalSegment: RoadSegment,
    replacementSegment: RoadSegment | null,
    originalPoints: readonly [RoadPoint, RoadPoint],
    startProgress: number,
    endProgress: number,
): RoadMarkingConfiguration | undefined {
    if (
        configuration === undefined ||
        replacementSegment === null ||
        configuration.segmentCrosswalks === undefined
    ) {
        return configuration;
    }

    const startDistance = calculateRoadDistanceAtProgress(
        originalSegment,
        originalPoints,
        startProgress,
    );
    const endDistance = calculateRoadDistanceAtProgress(
        originalSegment,
        originalPoints,
        endProgress,
    );
    const segmentCrosswalks = configuration.segmentCrosswalks.flatMap(
        (crosswalk) =>
            crosswalk.segmentId !== originalSegment.id
                ? [crosswalk]
                : crosswalk.distanceAlongSegment < startDistance ||
                    crosswalk.distanceAlongSegment > endDistance
                  ? []
                  : [
                        Object.freeze({
                            ...crosswalk,
                            distanceAlongSegment:
                                crosswalk.distanceAlongSegment - startDistance,
                            segmentId: replacementSegment.id,
                        }),
                    ],
    );

    return Object.freeze({
        ...configuration,
        segmentCrosswalks: Object.freeze(
            [...segmentCrosswalks].sort(compareSegmentCrosswalks),
        ),
    });
}

function createNetworkWithCrosswalkOverrides(
    network: RoadNetwork,
    overrides: readonly CrosswalkMarkingOverride[],
): RoadNetwork {
    return createNetworkWithMarkingConfiguration(network, {
        crosswalks: overrides,
        segmentCrosswalks: getSegmentCrosswalkMarkings(network),
    });
}

function createNetworkWithMarkingConfiguration(
    network: RoadNetwork,
    configuration: RoadMarkingConfiguration,
): RoadNetwork {
    const crosswalks: readonly CrosswalkMarkingOverride[] = [
        ...configuration.crosswalks,
    ].sort(compareCrosswalkOverrides);
    const segmentCrosswalks: readonly SegmentCrosswalkMarking[] = [
        ...(configuration.segmentCrosswalks ?? []),
    ].sort(compareSegmentCrosswalks);

    return {
        ...network,
        ...(crosswalks.length === 0 && segmentCrosswalks.length === 0
            ? { markingConfiguration: undefined }
            : {
                  markingConfiguration: Object.freeze({
                      ...network.markingConfiguration,
                      crosswalks: Object.freeze(crosswalks),
                      ...(segmentCrosswalks.length === 0
                          ? {}
                          : {
                                segmentCrosswalks:
                                    Object.freeze(segmentCrosswalks),
                            }),
                  }),
              }),
    };
}

function isValidCrosswalkOwner(
    network: RoadMarkingConfigurationNetwork,
    approach: CrosswalkApproach,
): boolean {
    const hasNode: boolean = network.nodes.some(
        (node) => node.id === approach.nodeId,
    );
    const segment: RoadSegment | undefined = network.segments.find(
        (candidate) => candidate.id === approach.segmentId,
    );

    return (
        hasNode &&
        segment !== undefined &&
        (segment.startNodeId === approach.nodeId ||
            segment.endNodeId === approach.nodeId)
    );
}

function compareCrosswalkOverrides(
    first: CrosswalkMarkingOverride,
    second: CrosswalkMarkingOverride,
): number {
    return (
        first.nodeId.localeCompare(second.nodeId) ||
        first.segmentId.localeCompare(second.segmentId)
    );
}

function createNextSegmentCrosswalkId(
    segmentId: string,
    existingIds: readonly string[],
): string {
    let index = 1;
    let id = `crosswalk:segment:${segmentId}:${index}`;
    while (existingIds.includes(id)) {
        index += 1;
        id = `crosswalk:segment:${segmentId}:${index}`;
    }
    return id;
}

function compareSegmentCrosswalks(
    first: SegmentCrosswalkMarking,
    second: SegmentCrosswalkMarking,
): number {
    return (
        first.segmentId.localeCompare(second.segmentId) ||
        first.distanceAlongSegment - second.distanceAlongSegment ||
        first.id.localeCompare(second.id)
    );
}

function getSegmentPoints(
    nodes: readonly RoadNode[],
    segment: RoadSegment,
): readonly [RoadNode['point'], RoadNode['point']] | null {
    const start = nodes.find((node) => node.id === segment.startNodeId);
    const end = nodes.find((node) => node.id === segment.endNodeId);

    return start === undefined || end === undefined
        ? null
        : [start.point, end.point];
}
