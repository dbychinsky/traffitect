import type { RoadNetwork, RoadSegment } from '#/roads/network';
import type { RoadNodeId } from '#/roads/model';
import {
    createRoadCrosswalkId,
    type CrosswalkApproach,
} from '#/roads/markings/crosswalkMarkings';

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
 * Stores semantic player-controlled road-marking overrides.
 *
 * Geometry, stripe dimensions, and world positions are resolved from the
 * current network and regional standard rather than persisted here.
 */
export interface RoadMarkingConfiguration {
    readonly crosswalks: readonly CrosswalkMarkingOverride[];
}

/**
 * Exposes the network fields owned by road-marking configuration.
 */
export interface RoadMarkingConfigurationNetwork {
    readonly markingConfiguration?: RoadMarkingConfiguration;
    readonly nodes: readonly { readonly id: RoadNodeId }[];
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

    return {
        ...network,
        markingConfiguration: Object.freeze({
            crosswalks: Object.freeze(overrides),
        }),
    };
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

    return overrides.length === 0
        ? undefined
        : Object.freeze({ crosswalks: Object.freeze(overrides) });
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
        crosswalks: Object.freeze(
            [...overrides].sort(compareCrosswalkOverrides),
        ),
    });
}

function createNetworkWithCrosswalkOverrides(
    network: RoadNetwork,
    overrides: readonly CrosswalkMarkingOverride[],
): RoadNetwork {
    if (overrides.length === 0) {
        return {
            nodes: network.nodes,
            segments: network.segments,
            ...(network.trafficSigns === undefined
                ? {}
                : { trafficSigns: network.trafficSigns }),
        };
    }

    return {
        ...network,
        markingConfiguration: Object.freeze({
            crosswalks: Object.freeze(
                [...overrides].sort(compareCrosswalkOverrides),
            ),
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
