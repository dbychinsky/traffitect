import type { RoadNetwork, RoadSegment, RoadNode } from '#/roads/network';
import {
    getRoadProfileLaneCount,
    isOneWayRoadProfile,
    type RoadPoint,
    type RoadSegmentId,
} from '#/roads/model';
import {
    createRoadCrosswalkId,
    type CrosswalkApproach,
} from '#/roads/markings/crosswalkIds';
import {
    calculateRoadDistanceAtProgress,
    calculateRoadSegmentPathLength,
} from '#/roads/roadNetworkPathGeometry';
import {
    findLongitudinalMarkingBoundary,
    type LongitudinalMarkingBoundaryId,
    type LongitudinalMarkingSide,
} from '#/roads/markings/longitudinalMarkingBoundaries';
import type {
    LongitudinalMarkingPattern,
    LongitudinalMarkingRole,
} from '#/roads/markings/roadMarkingStandards';
import {
    createLaneMovementOwnerKey,
    normalizeLaneMovementTypes,
    type LaneConnectionDestination,
    type LaneMovementConfiguration,
    type LaneMovementOwner,
} from '#/traffic/lanes/laneMovementConfiguration';
import type {
    LaneDirection,
    LaneMovementType,
} from '#/traffic/lanes/laneGraph';

/**
 * Selects how a road marking is resolved for its logical owner.
 *
 * Automatic is represented by an absent override in persisted network data.
 */
export type RoadMarkingMode = 'automatic' | 'custom' | 'disabled';

/**
 * Stores the selectable movement combination for one incoming lane.
 */
export interface LaneMovementEdit {
    readonly allowedMovements: readonly LaneMovementType[];
    readonly owner: LaneMovementOwner;
}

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
 * Identifies a transverse traffic-control pavement marking.
 */
export type TrafficControlMarkingType = 'stop-line' | 'yield-line';

/**
 * Identifies the incoming road approach that owns a traffic-control marking.
 *
 * The segment and node identify every incoming lane of the segment that ends
 * at the junction node.
 */
export interface TrafficControlMarkingApproach {
    readonly nodeId: string;
    readonly segmentId: RoadSegmentId;
}

/**
 * Stores the authoritative right-of-way control for one incoming approach.
 */
export interface ApproachControl extends TrafficControlMarkingApproach {
    readonly control: 'stop' | 'yield';
}

/**
 * Suppresses the automatic traffic-control marking of one approach.
 */
export interface DisabledTrafficControlMarkingOverride extends TrafficControlMarkingApproach {
    readonly mode: 'disabled';
}

/**
 * Places a player-configured traffic-control marking on one approach.
 *
 * The distance is measured along the incoming lanes from their junction end to
 * the marking centre line.
 * No geometry is stored, so the marking follows later road changes.
 */
export interface CustomTrafficControlMarkingOverride extends TrafficControlMarkingApproach {
    readonly distanceFromJunction: number;
    readonly mode: 'custom';
    readonly type: TrafficControlMarkingType;
}

/**
 * Stores a user override for the STOP or YIELD marking of one approach.
 *
 * An absent override means automatic behavior: the approach sign, if any,
 * produces its regional marking.
 */
export type TrafficControlMarkingOverride =
    CustomTrafficControlMarkingOverride | DisabledTrafficControlMarkingOverride;

/**
 * Stores one player-configured interval of a longitudinal marking line.
 *
 * The owner is the segment and its logical line. Distances are measured along
 * the segment path from its start node, so they follow the road geometry and
 * never store world coordinates.
 * Intervals of one owner never overlap.
 */
export interface LongitudinalMarkingOverride {
    readonly boundary: LongitudinalMarkingBoundaryId;
    readonly endDistance: number;
    readonly pattern: LongitudinalMarkingPattern;
    readonly role: LongitudinalMarkingRole;
    readonly segmentId: RoadSegmentId;
    /** Solid stripe side of a `solid-dashed` line, relative to the segment. */
    readonly solidSide?: LongitudinalMarkingSide;
    readonly startDistance: number;
}

/**
 * Describes one longitudinal marking edit over an interval of one line.
 *
 * `automatic` removes overrides inside the interval and keeps the rest.
 */
export interface LongitudinalMarkingEdit {
    readonly boundary: LongitudinalMarkingBoundaryId;
    readonly configuration:
        | 'automatic'
        | {
              readonly pattern: LongitudinalMarkingPattern;
              readonly solidSide?: LongitudinalMarkingSide;
          };
    readonly endDistance: number;
    readonly role: LongitudinalMarkingRole;
    readonly segmentId: RoadSegmentId;
    readonly startDistance: number;
}

/**
 * Stores one semantic pavement word placement.
 *
 * The distance is measured from the segment start node along the road
 * centreline.
 * Direction and lane index identify the directed lane without persisting a
 * generated lane ID or rendered geometry.
 */
export interface PavementWordMarking {
    readonly distanceAlongSegment: number;
    readonly direction: LaneDirection;
    readonly id: string;
    readonly laneIndex: number;
    readonly segmentId: RoadSegmentId;
    /**
     * Catalog ID is kept as a string so unknown future entries remain
     * removable after import.
     */
    readonly templateId: string;
}

/**
 * Suppresses automatically generated lane-use signs for one approach.
 */
export interface HiddenLaneUseControlSignOverride {
    readonly mode: 'hidden';
    readonly nodeId: string;
    readonly segmentId: RoadSegmentId;
}

/**
 * Shortest interval a longitudinal marking edit accepts.
 */
export const MINIMUM_LONGITUDINAL_MARKING_INTERVAL: number = 0.05;
const INTERVAL_EPSILON: number = 0.000001;

/**
 * Stores semantic player-controlled road-marking overrides.
 *
 * Geometry, stripe dimensions, and world positions are resolved from the
 * current network and regional standard rather than persisted here.
 */
export interface RoadMarkingConfiguration {
    readonly crosswalks: readonly CrosswalkMarkingOverride[];
    readonly laneMovements?: readonly LaneMovementConfiguration[];
    readonly segmentCrosswalks?: readonly SegmentCrosswalkMarking[];
    readonly trafficControlMarkings?: readonly TrafficControlMarkingOverride[];
    readonly longitudinalMarkings?: readonly LongitudinalMarkingOverride[];
    readonly pavementWords?: readonly PavementWordMarking[];
    readonly approachControls?: readonly ApproachControl[];
    readonly laneUseControlSigns?: readonly HiddenLaneUseControlSignOverride[];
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
 * Returns longitudinal marking overrides, keeping old network files valid.
 */
export function getLongitudinalMarkingOverrides(
    network: RoadMarkingConfigurationNetwork,
): readonly LongitudinalMarkingOverride[] {
    return network.markingConfiguration?.longitudinalMarkings ?? [];
}

/**
 * Returns lane-use movement configurations while retaining automatic behavior
 * for older network files.
 */
export function getLaneMovementConfigurations(
    network: RoadMarkingConfigurationNetwork,
): readonly LaneMovementConfiguration[] {
    return network.markingConfiguration?.laneMovements ?? [];
}

/**
 * Returns semantic pavement word placements while retaining old network files.
 */
export function getPavementWordMarkings(
    network: RoadMarkingConfigurationNetwork,
): readonly PavementWordMarking[] {
    return network.markingConfiguration?.pavementWords ?? [];
}

/**
 * Returns semantic presentation overrides for generated lane-use signs.
 */
export function getLaneUseControlSignOverrides(
    network: RoadMarkingConfigurationNetwork,
): readonly HiddenLaneUseControlSignOverride[] {
    return network.markingConfiguration?.laneUseControlSigns ?? [];
}

/**
 * Hides generated lane-use signs for one valid approach.
 */
export function hideLaneUseControlSigns(
    network: RoadNetwork,
    approach: TrafficControlMarkingApproach,
): RoadNetwork | null {
    if (!isValidLaneUseControlSignApproach(network, approach)) {
        return null;
    }

    return createNetworkWithMarkingConfiguration(network, {
        ...getMarkingConfigurationParts(network),
        laneUseControlSigns: [
            ...getLaneUseControlSignOverrides(network).filter(
                (override) => !isSameApproach(override, approach),
            ),
            { ...approach, mode: 'hidden' },
        ],
    });
}

/**
 * Restores automatic lane-use sign presentation on one approach.
 */
export function restoreAutomaticLaneUseControlSigns(
    network: RoadNetwork,
    approach: TrafficControlMarkingApproach,
): RoadNetwork {
    return createNetworkWithMarkingConfiguration(network, {
        ...getMarkingConfigurationParts(network),
        laneUseControlSigns: getLaneUseControlSignOverrides(network).filter(
            (override) => !isSameApproach(override, approach),
        ),
    });
}

/**
 * Adds or moves one pavement word placement.
 *
 * The caller validates template-specific placement rules before invoking this
 * mutation.
 */
export function setPavementWordMarking(
    network: RoadNetwork,
    marking: PavementWordMarking,
): RoadNetwork | null {
    if (!isValidPavementWordOwner(network, marking)) {
        return null;
    }

    return createNetworkWithMarkingConfiguration(network, {
        ...getMarkingConfigurationParts(network),
        pavementWords: [
            ...getPavementWordMarkings(network).filter(
                (candidate) => candidate.id !== marking.id,
            ),
            Object.freeze({ ...marking }),
        ],
    });
}

/**
 * Removes one pavement word by stable identity.
 */
export function removePavementWordMarking(
    network: RoadNetwork,
    id: string,
): RoadNetwork {
    return createNetworkWithMarkingConfiguration(network, {
        ...getMarkingConfigurationParts(network),
        pavementWords: getPavementWordMarkings(network).filter(
            (marking) => marking.id !== id,
        ),
    });
}

/**
 * Creates a deterministic unused identity for a new pavement word.
 */
export function createPavementWordMarkingId(
    segmentId: RoadSegmentId,
    direction: LaneDirection,
    laneIndex: number,
    templateId: string,
    existingIds: readonly string[],
): string {
    const prefix = `pavement-word:${segmentId}:${direction}:${laneIndex}:${templateId}`;
    let index: number = 1;
    let id: string = `${prefix}:${index}`;

    while (existingIds.includes(id)) {
        index += 1;
        id = `${prefix}:${index}`;
    }

    return id;
}

/**
 * Returns the persisted lane-use configuration for one semantic lane owner.
 */
export function getLaneMovementConfiguration(
    network: RoadMarkingConfigurationNetwork,
    owner: LaneMovementOwner,
): LaneMovementConfiguration | null {
    const ownerKey: string = createLaneMovementOwnerKey(owner);

    return (
        getLaneMovementConfigurations(network).find(
            (configuration) =>
                createLaneMovementOwnerKey(configuration) === ownerKey,
        ) ?? null
    );
}

/**
 * Saves one validated custom movement selection and preserves arrow visibility.
 *
 * Callers must validate that each selected movement has a physically valid
 * candidate and that the selection leaves at least one lane exit.
 */
export function setCustomLaneMovementConfiguration(
    network: RoadNetwork,
    edit: LaneMovementEdit,
): RoadNetwork | null {
    const allowedMovements: readonly LaneMovementType[] =
        normalizeLaneMovementTypes(edit.allowedMovements);

    if (
        !isValidLaneMovementOwner(network, edit.owner) ||
        allowedMovements.length === 0
    ) {
        return null;
    }

    const current = getLaneMovementConfiguration(network, edit.owner);
    const configuration: LaneMovementConfiguration = Object.freeze({
        ...edit.owner,
        allowedMovements,
        arrowVisibility: current?.arrowVisibility ?? 'visible',
        mode: 'custom',
    });

    return replaceLaneMovementConfiguration(network, configuration);
}

/**
 * Stores a candidate-validated explicit set of outgoing lane owners.
 *
 * Callers must check physical candidates and retain at least one valid exit.
 */
export function setExplicitLaneMovementConfiguration(
    network: RoadNetwork,
    owner: LaneMovementOwner,
    destinations: readonly LaneConnectionDestination[],
): RoadNetwork | null {
    if (
        !isValidLaneMovementOwner(network, owner) ||
        destinations.length === 0
    ) {
        return null;
    }
    const current = getLaneMovementConfiguration(network, owner);
    return replaceLaneMovementConfiguration(network, {
        ...owner,
        arrowVisibility: current?.arrowVisibility ?? 'visible',
        destinations,
        mode: 'explicit',
    });
}

/**
 * Hides the pavement arrow without changing the effective movement policy.
 */
export function hideLaneUseArrow(
    network: RoadNetwork,
    owner: LaneMovementOwner,
): RoadNetwork | null {
    if (!isValidLaneMovementOwner(network, owner)) {
        return null;
    }

    const current: LaneMovementConfiguration | null =
        getLaneMovementConfiguration(network, owner);
    const configuration: LaneMovementConfiguration = Object.freeze(
        current === null
            ? { ...owner, arrowVisibility: 'hidden', mode: 'automatic' }
            : { ...current, arrowVisibility: 'hidden' },
    );

    return replaceLaneMovementConfiguration(network, configuration);
}

/**
 * Makes the effective lane-use arrow visible without changing permissions.
 */
export function showLaneUseArrow(
    network: RoadNetwork,
    owner: LaneMovementOwner,
): RoadNetwork | null {
    if (!isValidLaneMovementOwner(network, owner)) {
        return null;
    }

    const current: LaneMovementConfiguration | null =
        getLaneMovementConfiguration(network, owner);
    const configuration: LaneMovementConfiguration = Object.freeze(
        current === null
            ? { ...owner, arrowVisibility: 'visible', mode: 'automatic' }
            : { ...current, arrowVisibility: 'visible' },
    );

    return replaceLaneMovementConfiguration(network, configuration);
}

/**
 * Restores the automatic connectivity policy while preserving arrow visibility.
 */
export function restoreAutomaticLaneMovementConfiguration(
    network: RoadNetwork,
    owner: LaneMovementOwner,
): RoadNetwork | null {
    if (!isValidLaneMovementOwner(network, owner)) {
        return null;
    }

    const current: LaneMovementConfiguration | null =
        getLaneMovementConfiguration(network, owner);
    const configuration: LaneMovementConfiguration = Object.freeze({
        ...owner,
        arrowVisibility: current?.arrowVisibility ?? 'hidden',
        mode: 'automatic',
    });

    return replaceLaneMovementConfiguration(network, configuration);
}

/**
 * Removes the settings that count the lanes of one approach. They would belong
 * to other lanes after a change of the turn lanes.
 */
export function clearApproachLaneSettings(
    network: RoadNetwork,
    segmentId: string,
    nodeId: string,
): RoadNetwork {
    const parts: MarkingConfigurationParts =
        getMarkingConfigurationParts(network);

    return createNetworkWithMarkingConfiguration(network, {
        ...parts,
        laneMovements: parts.laneMovements.filter(
            (configuration) =>
                configuration.segmentId !== segmentId ||
                configuration.nodeId !== nodeId,
        ),
        longitudinalMarkings: parts.longitudinalMarkings.filter(
            (override) =>
                override.segmentId !== segmentId ||
                !override.boundary.startsWith('divider:'),
        ),
    });
}

/**
 * Applies one longitudinal marking edit to an interval of one line.
 *
 * The new configuration replaces only the affected parts of earlier
 * intervals. Adjacent intervals with the same configuration are merged.
 * It returns null for an unknown segment or line, a role that does not match
 * the line, an interval shorter than the minimum, or an incomplete asymmetric
 * configuration.
 * Regional pattern permission is checked by the editor and by resolution.
 */
export function applyLongitudinalMarkingEdit(
    network: RoadNetwork,
    edit: LongitudinalMarkingEdit,
): RoadNetwork | null {
    const segment: RoadSegment | undefined = network.segments.find(
        (candidate) => candidate.id === edit.segmentId,
    );
    const points =
        segment === undefined ? null : getSegmentPoints(network.nodes, segment);

    if (
        segment === undefined ||
        points === null ||
        findLongitudinalMarkingBoundary(
            segment.profile,
            0,
            edit.boundary,
            edit.role,
        ) === null ||
        !isCompleteConfiguration(edit.configuration)
    ) {
        return null;
    }

    const segmentLength: number = calculateRoadSegmentPathLength(
        segment,
        points,
    );
    const startDistance: number = Math.max(
        0,
        Math.min(edit.startDistance, edit.endDistance),
    );
    const endDistance: number = Math.min(
        segmentLength,
        Math.max(edit.startDistance, edit.endDistance),
    );

    if (
        !Number.isFinite(startDistance) ||
        !Number.isFinite(endDistance) ||
        endDistance - startDistance < MINIMUM_LONGITUDINAL_MARKING_INTERVAL
    ) {
        return null;
    }

    const others: readonly LongitudinalMarkingOverride[] =
        getLongitudinalMarkingOverrides(network).filter(
            (override) => !isSameLongitudinalOwner(override, edit),
        );
    const owned: readonly LongitudinalMarkingOverride[] = replaceInterval(
        getLongitudinalMarkingOverrides(network).filter((override) =>
            isSameLongitudinalOwner(override, edit),
        ),
        startDistance,
        endDistance,
        edit.configuration === 'automatic'
            ? null
            : {
                  boundary: edit.boundary,
                  endDistance,
                  pattern: edit.configuration.pattern,
                  role: edit.role,
                  segmentId: edit.segmentId,
                  ...(edit.configuration.pattern === 'solid-dashed'
                      ? { solidSide: edit.configuration.solidSide }
                      : {}),
                  startDistance,
              },
    );

    return createNetworkWithMarkingConfiguration(network, {
        ...getMarkingConfigurationParts(network),
        longitudinalMarkings: [...others, ...owned],
    });
}

/**
 * Returns STOP and YIELD marking overrides, keeping old network files valid.
 */
export function getTrafficControlMarkingOverrides(
    network: RoadMarkingConfigurationNetwork,
): readonly TrafficControlMarkingOverride[] {
    return network.markingConfiguration?.trafficControlMarkings ?? [];
}

/**
 * Returns explicit STOP and YIELD controls for incoming approaches.
 */
export function getApproachControls(
    network: RoadMarkingConfigurationNetwork,
): readonly ApproachControl[] {
    return network.markingConfiguration?.approachControls ?? [];
}

/**
 * Sets one approach control and removes it when `control` is null.
 */
export function setApproachControl(
    network: RoadNetwork,
    approach: TrafficControlMarkingApproach,
    control: ApproachControl['control'] | null,
): RoadNetwork | null {
    if (
        !isValidTrafficControlOverride(network, {
            ...approach,
            mode: 'disabled',
        })
    ) {
        return null;
    }
    const approachControls = getApproachControls(network).filter(
        (candidate) => !isSameApproach(candidate, approach),
    );
    if (control !== null) {
        approachControls.push(
            Object.freeze({
                control,
                nodeId: approach.nodeId,
                segmentId: approach.segmentId,
            }),
        );
    }
    return createNetworkWithMarkingConfiguration(network, {
        ...getMarkingConfigurationParts(network),
        approachControls,
    });
}

/**
 * Returns the STOP or YIELD marking override of one approach, if one exists.
 */
export function getTrafficControlMarkingOverride(
    network: RoadMarkingConfigurationNetwork,
    approach: TrafficControlMarkingApproach,
): TrafficControlMarkingOverride | null {
    return (
        getTrafficControlMarkingOverrides(network).find((override) =>
            isSameApproach(override, approach),
        ) ?? null
    );
}

/**
 * Stores a custom or disabled STOP or YIELD marking override for one approach.
 *
 * It returns null when the approach has no owner in the network or a custom
 * distance is not a finite positive number.
 * Placement validity against the current geometry is checked separately, so a
 * stored custom marking survives later road changes that make it invalid.
 */
export function setTrafficControlMarkingOverride(
    network: RoadNetwork,
    override: TrafficControlMarkingOverride,
): RoadNetwork | null {
    if (!isValidTrafficControlOverride(network, override)) {
        return null;
    }

    return createNetworkWithMarkingConfiguration(network, {
        ...getMarkingConfigurationParts(network),
        trafficControlMarkings: [
            ...getTrafficControlMarkingOverrides(network).filter(
                (candidate) => !isSameApproach(candidate, override),
            ),
            Object.freeze({ ...override }),
        ],
    });
}

/**
 * Restores automatic STOP or YIELD marking behavior on one approach.
 */
export function removeTrafficControlMarkingOverride(
    network: RoadNetwork,
    approach: TrafficControlMarkingApproach,
): RoadNetwork {
    return createNetworkWithMarkingConfiguration(network, {
        ...getMarkingConfigurationParts(network),
        trafficControlMarkings: getTrafficControlMarkingOverrides(
            network,
        ).filter((candidate) => !isSameApproach(candidate, approach)),
    });
}

/**
 * Returns whether two network snapshots differ only in their marking
 * configuration.
 *
 * Roads and signs are compared by reference, which immutable network updates
 * keep for unchanged parts. Such a change needs new stop positions but no new
 * lane graph or vehicle simulation.
 */
export function hasOnlyMarkingConfigurationChanged(
    previous: RoadNetwork,
    next: RoadNetwork,
): boolean {
    return (
        previous !== next &&
        previous.nodes === next.nodes &&
        previous.segments === next.segments &&
        previous.trafficSigns === next.trafficSigns
    );
}

/**
 * Returns whether an otherwise marking-only update changes lane-use semantics.
 *
 * Lane-use rules alter effective graph connections.
 * Other marking edits only alter the presentation or stop positions.
 */
export function hasLaneMovementConfigurationChanged(
    previous: RoadNetwork,
    next: RoadNetwork,
): boolean {
    if (!hasOnlyMarkingConfigurationChanged(previous, next)) {
        return false;
    }

    const previousConfigurations: readonly LaneMovementConfiguration[] =
        getLaneMovementConfigurations(previous);
    const nextConfigurations: readonly LaneMovementConfiguration[] =
        getLaneMovementConfigurations(next);

    return !areLaneMovementConfigurationsEqual(
        previousConfigurations,
        nextConfigurations,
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
    ].sort(compareApproachOverrides);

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
        ...getMarkingConfigurationParts(network),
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
        ...getMarkingConfigurationParts(network),
        segmentCrosswalks: getSegmentCrosswalkMarkings(network).filter(
            (crosswalk) => crosswalk.id !== id,
        ),
    });
}

/**
 * Removes marking overrides whose semantic owner no longer exists.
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
            .sort(compareApproachOverrides);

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

    const trafficControlMarkings: readonly TrafficControlMarkingOverride[] =
        getTrafficControlMarkingOverrides(network).filter(
            (override, index, candidates) =>
                isValidTrafficControlOverride(network, override) &&
                candidates.findIndex((candidate) =>
                    isSameApproach(candidate, override),
                ) === index,
        );
    const approachControls: readonly ApproachControl[] = getApproachControls(
        network,
    ).filter(
        (control, index, controls) =>
            isValidTrafficControlOverride(network, {
                ...control,
                mode: 'disabled',
            }) &&
            controls.findIndex((candidate) =>
                isSameApproach(candidate, control),
            ) === index,
    );
    const laneUseControlSigns: readonly HiddenLaneUseControlSignOverride[] =
        getLaneUseControlSignOverrides(network).filter(
            (override, index, overrides) =>
                isValidLaneUseControlSignApproach(network, override) &&
                overrides.findIndex((candidate) =>
                    isSameApproach(candidate, override),
                ) === index,
        );

    const longitudinalMarkings: readonly LongitudinalMarkingOverride[] =
        normalizeLongitudinalOverrides(
            getLongitudinalMarkingOverrides(network).filter((override) => {
                const segment: RoadSegment | undefined = network.segments.find(
                    (candidate) => candidate.id === override.segmentId,
                );

                // A line that the current profile no longer has, or that has a
                // different role now, is never moved to another line.
                return (
                    segment !== undefined &&
                    findLongitudinalMarkingBoundary(
                        segment.profile,
                        0,
                        override.boundary,
                        override.role,
                    ) !== null &&
                    Number.isFinite(override.startDistance) &&
                    Number.isFinite(override.endDistance) &&
                    override.startDistance >= 0 &&
                    override.endDistance - override.startDistance >
                        INTERVAL_EPSILON &&
                    isCompleteConfiguration(override)
                );
            }),
        );
    const laneMovements: readonly LaneMovementConfiguration[] =
        getLaneMovementConfigurations(network).filter(
            (configuration, index, configurations) =>
                isValidLaneMovementConfiguration(network, configuration) &&
                configurations.findIndex(
                    (candidate) =>
                        createLaneMovementOwnerKey(candidate) ===
                        createLaneMovementOwnerKey(configuration),
                ) === index,
        );
    const pavementWords: readonly PavementWordMarking[] =
        getPavementWordMarkings(network)
            .filter(
                (marking, index, candidates) =>
                    Number.isFinite(marking.distanceAlongSegment) &&
                    marking.distanceAlongSegment >= 0 &&
                    // A narrower road can lose the lane of a word.
                    network.segments.some(
                        (segment) =>
                            segment.id === marking.segmentId &&
                            marking.laneIndex <
                                getLaneCount(
                                    segment.profile,
                                    marking.direction,
                                ),
                    ) &&
                    marking.id.length > 0 &&
                    candidates.findIndex(
                        (candidate) => candidate.id === marking.id,
                    ) === index,
            )
            .sort(comparePavementWordMarkings);

    return createMarkingConfiguration({
        crosswalks: overrides,
        laneMovements,
        longitudinalMarkings,
        pavementWords,
        segmentCrosswalks,
        trafficControlMarkings,
        approachControls,
        laneUseControlSigns,
    });
}

/**
 * Migrates crosswalk and STOP or YIELD marking overrides to the replacement
 * segment retaining each original junction endpoint after a segment split.
 *
 * A custom marking keeps its distance from the junction, because the
 * replacement segment ends at the same junction as the original one.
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

    const remapApproach = <T extends TrafficControlMarkingApproach>(
        override: T,
    ): T => {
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
    };

    return createMarkingConfiguration({
        crosswalks: configuration.crosswalks.map(remapApproach),
        laneMovements: (configuration.laneMovements ?? []).map((movement) => {
            const remapped = remapApproach(movement);
            return remapped.mode !== 'explicit'
                ? remapped
                : {
                      ...remapped,
                      destinations: remapped.destinations.map((destination) => {
                          const target = remapApproach({
                              ...destination,
                              nodeId: movement.nodeId,
                          });
                          return {
                              direction: target.direction,
                              laneIndex: target.laneIndex,
                              segmentId: target.segmentId,
                          };
                      }),
                  };
        }),
        longitudinalMarkings: configuration.longitudinalMarkings ?? [],
        pavementWords: configuration.pavementWords ?? [],
        segmentCrosswalks: configuration.segmentCrosswalks ?? [],
        trafficControlMarkings: (
            configuration.trafficControlMarkings ?? []
        ).map(remapApproach),
        approachControls: (configuration.approachControls ?? []).map(
            remapApproach,
        ),
        laneUseControlSigns: (configuration.laneUseControlSigns ?? []).map(
            remapApproach,
        ),
    });
}

/**
 * Splits longitudinal marking intervals over the replacement segments of a
 * split segment using their physical path lengths.
 *
 * An interval that spans a split point becomes one interval on each piece.
 * The replacement pieces keep the original direction, so line identities and
 * asymmetric sides are unchanged.
 */
export function remapLongitudinalMarkingsForSplitSegment(
    configuration: RoadMarkingConfiguration | undefined,
    originalSegment: RoadSegment,
    replacementSegments: readonly RoadSegment[],
    nodes: readonly RoadNode[],
): RoadMarkingConfiguration | undefined {
    if (
        configuration?.longitudinalMarkings === undefined ||
        replacementSegments.length === 0
    ) {
        return configuration;
    }

    let pieceStart: number = 0;
    const pieceRanges = replacementSegments.map((segment) => {
        const points = getSegmentPoints(nodes, segment);
        const length: number =
            points === null
                ? 0
                : calculateRoadSegmentPathLength(segment, points);
        const range = { end: pieceStart + length, segment, start: pieceStart };

        pieceStart += length;
        return range;
    });
    const longitudinalMarkings = configuration.longitudinalMarkings.flatMap(
        (override) =>
            override.segmentId !== originalSegment.id
                ? [override]
                : pieceRanges.flatMap(({ end, segment, start }) => {
                      const from: number = Math.max(
                          override.startDistance,
                          start,
                      );
                      const to: number = Math.min(override.endDistance, end);

                      return to - from > INTERVAL_EPSILON
                          ? [
                                Object.freeze({
                                    ...override,
                                    endDistance: to - start,
                                    segmentId: segment.id,
                                    startDistance: from - start,
                                }),
                            ]
                          : [];
                  }),
    );

    return createMarkingConfiguration({
        crosswalks: configuration.crosswalks,
        laneMovements: configuration.laneMovements ?? [],
        longitudinalMarkings,
        pavementWords: configuration.pavementWords ?? [],
        segmentCrosswalks: configuration.segmentCrosswalks ?? [],
        trafficControlMarkings: configuration.trafficControlMarkings ?? [],
        approachControls: configuration.approachControls ?? [],
        laneUseControlSigns: configuration.laneUseControlSigns ?? [],
    });
}

/**
 * Migrates pavement words to split pieces using their physical centre
 * distance.
 *
 * A word whose centre lies exactly on a split is kept on the earlier piece.
 * This deterministic centre ownership avoids duplicating a word when its
 * footprint crosses the split point.
 */
export function remapPavementWordsForSplitSegment(
    configuration: RoadMarkingConfiguration | undefined,
    originalSegment: RoadSegment,
    replacementSegments: readonly RoadSegment[],
    nodes: readonly RoadNode[],
): RoadMarkingConfiguration | undefined {
    if (
        configuration === undefined ||
        replacementSegments.length === 0 ||
        configuration.pavementWords === undefined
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
    const pavementWords = configuration.pavementWords.flatMap((marking) => {
        if (marking.segmentId !== originalSegment.id) {
            return [marking];
        }

        const distance: number = Math.min(
            Math.max(marking.distanceAlongSegment, 0),
            calculateRoadSegmentPathLength(originalSegment, originalPoints),
        );
        let travelled: number = 0;
        let replacementIndex: number = replacementLengths.length - 1;

        for (
            let index: number = 0;
            index < replacementLengths.length;
            index += 1
        ) {
            const length: number = replacementLengths[index];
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
                      ...marking,
                      distanceAlongSegment: Math.max(0, distance - travelled),
                      segmentId: replacement.id,
                  }),
              ];
    });

    return createMarkingConfiguration({
        crosswalks: configuration.crosswalks,
        laneMovements: configuration.laneMovements ?? [],
        longitudinalMarkings: configuration.longitudinalMarkings ?? [],
        pavementWords,
        segmentCrosswalks: configuration.segmentCrosswalks ?? [],
        trafficControlMarkings: configuration.trafficControlMarkings ?? [],
        approachControls: configuration.approachControls ?? [],
        laneUseControlSigns: configuration.laneUseControlSigns ?? [],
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
 * Moves the settings of a segment to the road that it forms with the segment
 * before it.
 *
 * The joined road keeps the ID of the first segment, so only the settings of
 * the second one change. Settings of the junction between them have no owner
 * any more, and pruning removes them.
 */
export function remapMarkingsForJoinedSegments(
    configuration: RoadMarkingConfiguration | undefined,
    secondSegment: RoadSegment,
    joinedSegment: RoadSegment,
    firstLength: number,
): RoadMarkingConfiguration | undefined {
    const remapped: RoadMarkingConfiguration | undefined =
        remapCrosswalkOverridesForSplitSegment(configuration, secondSegment, [
            joinedSegment,
        ]);
    if (remapped === undefined) {
        return undefined;
    }

    const moveAlongRoad = <
        T extends {
            readonly distanceAlongSegment: number;
            readonly segmentId: RoadSegment['id'];
        },
    >(
        marking: T,
    ): T =>
        marking.segmentId !== secondSegment.id
            ? marking
            : Object.freeze({
                  ...marking,
                  distanceAlongSegment:
                      marking.distanceAlongSegment + firstLength,
                  segmentId: joinedSegment.id,
              });

    return createMarkingConfiguration({
        crosswalks: remapped.crosswalks,
        laneMovements: remapped.laneMovements ?? [],
        longitudinalMarkings: (remapped.longitudinalMarkings ?? []).map(
            (override) =>
                override.segmentId !== secondSegment.id
                    ? override
                    : Object.freeze({
                          ...override,
                          endDistance: override.endDistance + firstLength,
                          segmentId: joinedSegment.id,
                          startDistance: override.startDistance + firstLength,
                      }),
        ),
        pavementWords: (remapped.pavementWords ?? []).map(moveAlongRoad),
        segmentCrosswalks: (remapped.segmentCrosswalks ?? []).map(
            moveAlongRoad,
        ),
        trafficControlMarkings: remapped.trafficControlMarkings ?? [],
        approachControls: remapped.approachControls ?? [],
        laneUseControlSigns: remapped.laneUseControlSigns ?? [],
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
    if (configuration === undefined || replacementSegment === null) {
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
    const segmentCrosswalks = (configuration.segmentCrosswalks ?? []).flatMap(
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

    const longitudinalMarkings = (
        configuration.longitudinalMarkings ?? []
    ).flatMap((override) => {
        if (override.segmentId !== originalSegment.id) {
            return [override];
        }

        const from: number = Math.max(override.startDistance, startDistance);
        const to: number = Math.min(override.endDistance, endDistance);

        return to - from > INTERVAL_EPSILON
            ? [
                  Object.freeze({
                      ...override,
                      endDistance: to - startDistance,
                      segmentId: replacementSegment.id,
                      startDistance: from - startDistance,
                  }),
              ]
            : [];
    });

    const pavementWords = (configuration.pavementWords ?? []).flatMap(
        (marking) =>
            marking.segmentId !== originalSegment.id
                ? [marking]
                : marking.distanceAlongSegment < startDistance ||
                    marking.distanceAlongSegment > endDistance
                  ? []
                  : [
                        Object.freeze({
                            ...marking,
                            distanceAlongSegment:
                                marking.distanceAlongSegment - startDistance,
                            segmentId: replacementSegment.id,
                        }),
                    ],
    );

    return createMarkingConfiguration({
        crosswalks: configuration.crosswalks,
        laneMovements: configuration.laneMovements ?? [],
        longitudinalMarkings,
        pavementWords,
        segmentCrosswalks,
        trafficControlMarkings: configuration.trafficControlMarkings ?? [],
        approachControls: configuration.approachControls ?? [],
        laneUseControlSigns: configuration.laneUseControlSigns ?? [],
    });
}

function createNetworkWithCrosswalkOverrides(
    network: RoadNetwork,
    overrides: readonly CrosswalkMarkingOverride[],
): RoadNetwork {
    return createNetworkWithMarkingConfiguration(network, {
        ...getMarkingConfigurationParts(network),
        crosswalks: overrides,
    });
}

function replaceLaneMovementConfiguration(
    network: RoadNetwork,
    configuration: LaneMovementConfiguration,
): RoadNetwork {
    const ownerKey: string = createLaneMovementOwnerKey(configuration);

    return createNetworkWithMarkingConfiguration(network, {
        ...getMarkingConfigurationParts(network),
        laneMovements: [
            ...getLaneMovementConfigurations(network).filter(
                (candidate) =>
                    createLaneMovementOwnerKey(candidate) !== ownerKey,
            ),
            configuration,
        ],
    });
}

interface MarkingConfigurationParts {
    readonly crosswalks: readonly CrosswalkMarkingOverride[];
    readonly laneMovements: readonly LaneMovementConfiguration[];
    readonly longitudinalMarkings: readonly LongitudinalMarkingOverride[];
    readonly pavementWords: readonly PavementWordMarking[];
    readonly segmentCrosswalks: readonly SegmentCrosswalkMarking[];
    readonly trafficControlMarkings: readonly TrafficControlMarkingOverride[];
    readonly approachControls: readonly ApproachControl[];
    readonly laneUseControlSigns: readonly HiddenLaneUseControlSignOverride[];
}

function getMarkingConfigurationParts(
    network: RoadMarkingConfigurationNetwork,
): MarkingConfigurationParts {
    return {
        crosswalks: getCrosswalkMarkingOverrides(network),
        laneMovements: getLaneMovementConfigurations(network),
        longitudinalMarkings: getLongitudinalMarkingOverrides(network),
        pavementWords: getPavementWordMarkings(network),
        segmentCrosswalks: getSegmentCrosswalkMarkings(network),
        trafficControlMarkings: getTrafficControlMarkingOverrides(network),
        approachControls: getApproachControls(network),
        laneUseControlSigns: getLaneUseControlSignOverrides(network),
    };
}

function createNetworkWithMarkingConfiguration(
    network: RoadNetwork,
    parts: MarkingConfigurationParts,
): RoadNetwork {
    return {
        ...network,
        markingConfiguration: createMarkingConfiguration(parts),
    };
}

/**
 * Builds a sorted, frozen configuration from all marking categories.
 *
 * Every category is written explicitly, so a change to one category neither
 * keeps stale entries of another category nor discards them.
 */
function createMarkingConfiguration(
    parts: MarkingConfigurationParts,
): RoadMarkingConfiguration | undefined {
    const crosswalks: readonly CrosswalkMarkingOverride[] = [
        ...parts.crosswalks,
    ].sort(compareApproachOverrides);
    const laneMovements: readonly LaneMovementConfiguration[] = [
        ...parts.laneMovements,
    ].sort(compareLaneMovementConfigurations);
    const segmentCrosswalks: readonly SegmentCrosswalkMarking[] = [
        ...parts.segmentCrosswalks,
    ].sort(compareSegmentCrosswalks);
    const trafficControlMarkings: readonly TrafficControlMarkingOverride[] = [
        ...parts.trafficControlMarkings,
    ].sort(compareApproachOverrides);
    const approachControls: readonly ApproachControl[] = [
        ...parts.approachControls,
    ].sort(compareApproachOverrides);
    const longitudinalMarkings: readonly LongitudinalMarkingOverride[] = [
        ...parts.longitudinalMarkings,
    ].sort(compareLongitudinalOverrides);
    const pavementWords: readonly PavementWordMarking[] = [
        ...parts.pavementWords,
    ].sort(comparePavementWordMarkings);
    const laneUseControlSigns: readonly HiddenLaneUseControlSignOverride[] = [
        ...parts.laneUseControlSigns,
    ].sort(compareApproachOverrides);

    if (
        crosswalks.length === 0 &&
        laneMovements.length === 0 &&
        segmentCrosswalks.length === 0 &&
        trafficControlMarkings.length === 0 &&
        approachControls.length === 0 &&
        longitudinalMarkings.length === 0 &&
        pavementWords.length === 0 &&
        laneUseControlSigns.length === 0
    ) {
        return undefined;
    }

    return Object.freeze({
        crosswalks: Object.freeze(crosswalks),
        ...(laneMovements.length === 0
            ? {}
            : {
                  laneMovements: Object.freeze(
                      laneMovements.map((configuration) =>
                          Object.freeze(
                              configuration.mode === 'custom'
                                  ? {
                                        ...configuration,
                                        allowedMovements: Object.freeze([
                                            ...configuration.allowedMovements,
                                        ]),
                                    }
                                  : configuration.mode === 'explicit'
                                    ? {
                                          ...configuration,
                                          destinations: Object.freeze(
                                              configuration.destinations.map(
                                                  (destination) =>
                                                      Object.freeze({
                                                          ...destination,
                                                      }),
                                              ),
                                          ),
                                      }
                                    : { ...configuration },
                          ),
                      ),
                  ),
              }),
        ...(segmentCrosswalks.length === 0
            ? {}
            : { segmentCrosswalks: Object.freeze(segmentCrosswalks) }),
        ...(trafficControlMarkings.length === 0
            ? {}
            : {
                  trafficControlMarkings: Object.freeze(trafficControlMarkings),
              }),
        ...(approachControls.length === 0
            ? {}
            : { approachControls: Object.freeze(approachControls) }),
        ...(laneUseControlSigns.length === 0
            ? {}
            : { laneUseControlSigns: Object.freeze(laneUseControlSigns) }),
        ...(longitudinalMarkings.length === 0
            ? {}
            : {
                  longitudinalMarkings: Object.freeze(
                      longitudinalMarkings.map((override) =>
                          Object.freeze(override),
                      ),
                  ),
              }),
        ...(pavementWords.length === 0
            ? {}
            : { pavementWords: Object.freeze(pavementWords) }),
    });
}

function isSameLongitudinalOwner(
    first: Pick<LongitudinalMarkingOverride, 'boundary' | 'segmentId'>,
    second: Pick<LongitudinalMarkingOverride, 'boundary' | 'segmentId'>,
): boolean {
    return (
        first.segmentId === second.segmentId &&
        first.boundary === second.boundary
    );
}

function isCompleteConfiguration(
    configuration: LongitudinalMarkingEdit['configuration'],
): boolean {
    return (
        configuration === 'automatic' ||
        (configuration.pattern === 'solid-dashed'
            ? configuration.solidSide === 'left' ||
              configuration.solidSide === 'right'
            : configuration.solidSide === undefined)
    );
}

function isSameLongitudinalConfiguration(
    first: LongitudinalMarkingOverride,
    second: LongitudinalMarkingOverride,
): boolean {
    return (
        first.pattern === second.pattern &&
        first.solidSide === second.solidSide &&
        first.role === second.role
    );
}

/**
 * Replaces the part of one owner's intervals inside a range.
 *
 * Parts outside the range stay unchanged. A null replacement restores
 * automatic behavior inside the range.
 */
function replaceInterval(
    owned: readonly LongitudinalMarkingOverride[],
    startDistance: number,
    endDistance: number,
    replacement: LongitudinalMarkingOverride | null,
): readonly LongitudinalMarkingOverride[] {
    const kept: LongitudinalMarkingOverride[] = owned.flatMap((override) => {
        if (
            override.endDistance <= startDistance ||
            override.startDistance >= endDistance
        ) {
            return [override];
        }

        return [
            ...(override.startDistance < startDistance
                ? [{ ...override, endDistance: startDistance }]
                : []),
            ...(override.endDistance > endDistance
                ? [{ ...override, startDistance: endDistance }]
                : []),
        ];
    });

    return normalizeLongitudinalOverrides(
        replacement === null ? kept : [...kept, replacement],
    );
}

/**
 * Sorts intervals, drops empty ones, and merges touching intervals of one
 * owner that share a configuration.
 */
function normalizeLongitudinalOverrides(
    overrides: readonly LongitudinalMarkingOverride[],
): readonly LongitudinalMarkingOverride[] {
    const result: LongitudinalMarkingOverride[] = [];

    for (const override of [...overrides].sort(compareLongitudinalOverrides)) {
        if (override.endDistance - override.startDistance <= INTERVAL_EPSILON) {
            continue;
        }

        const previous: LongitudinalMarkingOverride | undefined = result.at(-1);

        if (
            previous !== undefined &&
            isSameLongitudinalOwner(previous, override) &&
            override.startDistance <= previous.endDistance + INTERVAL_EPSILON
        ) {
            if (isSameLongitudinalConfiguration(previous, override)) {
                result[result.length - 1] = {
                    ...previous,
                    endDistance: Math.max(
                        previous.endDistance,
                        override.endDistance,
                    ),
                };
                continue;
            }
            if (override.startDistance < previous.endDistance) {
                // Overlapping imported intervals: the later start wins.
                result[result.length - 1] = {
                    ...previous,
                    endDistance: override.startDistance,
                };
            }
        }

        result.push(override);
    }

    return result.filter(
        (override) =>
            override.endDistance - override.startDistance > INTERVAL_EPSILON,
    );
}

function compareLongitudinalOverrides(
    first: LongitudinalMarkingOverride,
    second: LongitudinalMarkingOverride,
): number {
    return (
        first.segmentId.localeCompare(second.segmentId) ||
        first.boundary.localeCompare(second.boundary) ||
        first.startDistance - second.startDistance
    );
}

function compareLaneMovementConfigurations(
    first: LaneMovementConfiguration,
    second: LaneMovementConfiguration,
): number {
    return createLaneMovementOwnerKey(first).localeCompare(
        createLaneMovementOwnerKey(second),
    );
}

function areLaneMovementConfigurationsEqual(
    first: readonly LaneMovementConfiguration[],
    second: readonly LaneMovementConfiguration[],
): boolean {
    return (
        first.length === second.length &&
        first.every((configuration, index) => {
            const candidate: LaneMovementConfiguration | undefined =
                second[index];

            return (
                candidate !== undefined &&
                configuration.arrowVisibility === candidate.arrowVisibility &&
                configuration.mode === candidate.mode &&
                createLaneMovementOwnerKey(configuration) ===
                    createLaneMovementOwnerKey(candidate) &&
                (configuration.mode === 'automatic'
                    ? candidate.mode === 'automatic'
                    : configuration.mode === 'custom'
                      ? candidate.mode === 'custom' &&
                        configuration.allowedMovements.length ===
                            candidate.allowedMovements.length &&
                        configuration.allowedMovements.every(
                            (movement, movementIndex) =>
                                movement ===
                                candidate.allowedMovements[movementIndex],
                        )
                      : candidate.mode === 'explicit' &&
                        configuration.destinations.length ===
                            candidate.destinations.length &&
                        configuration.destinations.every(
                            (destination, destinationIndex) => {
                                const target =
                                    candidate.destinations[destinationIndex];
                                return (
                                    destination.direction ===
                                        target.direction &&
                                    destination.laneIndex ===
                                        target.laneIndex &&
                                    destination.segmentId === target.segmentId
                                );
                            },
                        ))
            );
        })
    );
}

function isSameApproach(
    first: TrafficControlMarkingApproach,
    second: TrafficControlMarkingApproach,
): boolean {
    return (
        first.nodeId === second.nodeId && first.segmentId === second.segmentId
    );
}

function isValidTrafficControlOverride(
    network: RoadMarkingConfigurationNetwork,
    override: TrafficControlMarkingOverride,
): boolean {
    return (
        isValidCrosswalkOwner(network, override) &&
        (override.mode === 'disabled' ||
            (Number.isFinite(override.distanceFromJunction) &&
                override.distanceFromJunction > 0))
    );
}

function isValidCrosswalkOwner(
    network: RoadMarkingConfigurationNetwork,
    approach: TrafficControlMarkingApproach,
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

function isValidLaneUseControlSignApproach(
    network: RoadMarkingConfigurationNetwork,
    approach: TrafficControlMarkingApproach,
): boolean {
    const segment: RoadSegment | undefined = network.segments.find(
        (candidate) => candidate.id === approach.segmentId,
    );

    return (
        isValidCrosswalkOwner(network, approach) &&
        segment !== undefined &&
        (!isOneWayRoadProfile(segment.profile) ||
            segment.endNodeId === approach.nodeId)
    );
}

function isValidLaneMovementConfiguration(
    network: RoadMarkingConfigurationNetwork,
    configuration: LaneMovementConfiguration,
): boolean {
    return (
        isValidLaneMovementOwner(network, configuration) &&
        (configuration.mode === 'automatic' ||
            configuration.mode === 'explicit' ||
            normalizeLaneMovementTypes(configuration.allowedMovements).length >
                0)
    );
}

function isValidLaneMovementOwner(
    network: RoadMarkingConfigurationNetwork,
    owner: LaneMovementOwner,
): boolean {
    const segment: RoadSegment | undefined = network.segments.find(
        (candidate) => candidate.id === owner.segmentId,
    );

    return (
        segment !== undefined &&
        network.nodes.some((node) => node.id === owner.nodeId) &&
        (owner.direction === 'forward'
            ? segment.endNodeId === owner.nodeId
            : segment.startNodeId === owner.nodeId) &&
        Number.isInteger(owner.laneIndex) &&
        owner.laneIndex >= 0 &&
        owner.laneIndex < getLaneCount(segment.profile, owner.direction)
    );
}

function isValidPavementWordOwner(
    network: RoadMarkingConfigurationNetwork,
    marking: PavementWordMarking,
): boolean {
    const segment: RoadSegment | undefined = network.segments.find(
        (candidate) => candidate.id === marking.segmentId,
    );
    const points =
        segment === undefined ? null : getSegmentPoints(network.nodes, segment);
    const segmentLength =
        segment === undefined || points === null
            ? 0
            : calculateRoadSegmentPathLength(segment, points);

    return (
        segment !== undefined &&
        marking.id.length > 0 &&
        marking.templateId.length > 0 &&
        (marking.direction === 'forward' || marking.direction === 'backward') &&
        Number.isInteger(marking.laneIndex) &&
        marking.laneIndex >= 0 &&
        marking.laneIndex < getLaneCount(segment.profile, marking.direction) &&
        Number.isFinite(marking.distanceAlongSegment) &&
        marking.distanceAlongSegment >= 0 &&
        marking.distanceAlongSegment <= segmentLength
    );
}

function getLaneCount(
    profile: RoadSegment['profile'],
    direction: LaneMovementOwner['direction'],
): number {
    return getRoadProfileLaneCount(profile, direction);
}

function compareApproachOverrides(
    first: TrafficControlMarkingApproach,
    second: TrafficControlMarkingApproach,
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

function comparePavementWordMarkings(
    first: PavementWordMarking,
    second: PavementWordMarking,
): number {
    return (
        first.segmentId.localeCompare(second.segmentId) ||
        first.distanceAlongSegment - second.distanceAlongSegment ||
        first.direction.localeCompare(second.direction) ||
        first.laneIndex - second.laneIndex ||
        first.templateId.localeCompare(second.templateId) ||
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
