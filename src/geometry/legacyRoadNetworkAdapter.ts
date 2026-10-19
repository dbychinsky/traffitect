import type {
    RoadNetwork,
    RoadNode,
    RoadProfile,
    RoadSegment,
} from '#/geometry/roadGeometryTypes';

const LEGACY_PROFILE_IDS = ['local', 'wide', 'highway'] as const;
const LEGACY_ROAD_TYPES = ['highway', 'local', 'street'] as const;
const PROFILE_WIDTH_EPSILON = 1e-9;

/** The profile identities defined by the legacy road model. */
export type LegacyRoadProfileId = (typeof LEGACY_PROFILE_IDS)[number];

/** The legacy semantic values used before profile IDs were introduced. */
export type LegacyRoadType = (typeof LEGACY_ROAD_TYPES)[number];

/** A legacy world position, including the elevation that the current model cannot store. */
export interface LegacyWorldPosition {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

/** The legacy straight or cubic segment geometry. */
export type LegacyRoadSegmentGeometry =
    | { readonly kind: 'straight' }
    | {
          readonly kind: 'cubic-bezier';
          readonly startControl: LegacyWorldPosition;
          readonly endControl: LegacyWorldPosition;
      };

/** A source-grounded legacy node record. */
export interface LegacyRoadNodeRecord {
    readonly id: string;
    readonly position: LegacyWorldPosition;
}

/** A source-grounded legacy segment record with runtime-validatable references. */
export interface LegacyRoadSegmentRecord {
    readonly id: string;
    readonly startNodeId: string;
    readonly endNodeId: string;
    readonly profileId?: string;
    readonly type?: string;
    readonly geometry?: LegacyRoadSegmentGeometry;
}

/** The in-memory legacy network shape used by the old road editor. */
export interface LegacyRoadNetworkRecord {
    readonly nodes: Readonly<Record<string, LegacyRoadNodeRecord>>;
    readonly segments: Readonly<Record<string, LegacyRoadSegmentRecord>>;
    readonly nextNodeIndex: number;
    readonly nextSegmentIndex: number;
}

/** The complete legacy profile data required by later lane and rendering migration. */
export interface LegacyRoadProfileDefinition {
    readonly id: string;
    readonly label: string;
    readonly directionalLaneCount: number;
    readonly totalLaneCount: number;
    readonly laneWidth: number;
    readonly width: number;
    readonly materialRole: 'road' | 'highway';
}

/** An injectable profile catalog used to validate the legacy profile boundary. */
export type LegacyRoadProfileCatalog = Readonly<
    Record<string, LegacyRoadProfileDefinition>
>;

/** Optional adapter inputs that keep profile validation independent from the legacy module. */
export interface LegacyRoadNetworkAdapterOptions {
    readonly profiles?: LegacyRoadProfileCatalog;
}

/** A deterministic identity mapping preserved by the adapter. */
export interface LegacySourceIdMapping {
    readonly legacyId: string;
    readonly currentId: string;
}

/** Source node and segment identity mappings returned with a successful conversion. */
export interface LegacySourceIdMappings {
    readonly nodeIds: readonly LegacySourceIdMapping[];
    readonly segmentIds: readonly LegacySourceIdMapping[];
}

/** Legacy profile semantics preserved separately from the width-only compiler profile. */
export interface LegacyProfileMetadata {
    readonly id: LegacyRoadProfileId;
    readonly label: string;
    readonly directionalLaneCount: number;
    readonly totalLaneCount: number;
    readonly laneWidth: number;
    readonly materialRole: 'road' | 'highway';
}

/** Maps one legacy profile identity to the current geometric profile and metadata. */
export interface LegacyProfileMapping {
    readonly legacyProfileId: LegacyRoadProfileId;
    readonly currentProfileId: string;
    readonly geometry: RoadProfile;
    readonly metadata: LegacyProfileMetadata;
}

/** Subject identifiers attached to one adapter diagnostic. */
export interface LegacyAdapterDiagnosticSubject {
    readonly nodeIds?: readonly string[];
    readonly segmentIds?: readonly string[];
    readonly profileIds?: readonly string[];
}

/** Cubic metadata retained when the adapter rejects invalid geometry. */
export interface UnsupportedCubicGeometryMetadata {
    readonly kind: 'cubic-bezier';
    readonly startControl: LegacyWorldPosition;
    readonly endControl: LegacyWorldPosition;
}

/** Typed failure categories emitted before a legacy network reaches the compiler. */
export type LegacyAdapterDiagnosticCode =
    | 'DUPLICATE_NODE_ID'
    | 'DUPLICATE_PROFILE_ID'
    | 'DUPLICATE_SEGMENT_ID'
    | 'IDENTITY_MAPPING_CONFLICT'
    | 'INCONSISTENT_PROFILE_REFERENCE'
    | 'INVALID_COORDINATE'
    | 'INVALID_PROFILE_METADATA'
    | 'INVALID_PROFILE_WIDTH'
    | 'MISSING_NODE'
    | 'MISSING_PROFILE_DEFINITION'
    | 'MISSING_PROFILE_REFERENCE'
    | 'UNKNOWN_PROFILE'
    | 'UNKNOWN_ROAD_TYPE'
    | 'UNSUPPORTED_CUBIC_GEOMETRY'
    | 'UNSUPPORTED_ELEVATION';

/** Structured evidence for one rejected legacy source record. */
export interface LegacyAdapterDiagnostic {
    readonly code: LegacyAdapterDiagnosticCode;
    readonly message: string;
    readonly explanation: string;
    readonly subject: LegacyAdapterDiagnosticSubject;
    readonly cubicGeometry?: UnsupportedCubicGeometryMetadata;
}

/** Successful conversion result with source identity and profile metadata. */
export interface LegacyRoadNetworkAdapterSuccess {
    readonly ok: true;
    readonly network: RoadNetwork;
    readonly idMappings: LegacySourceIdMappings;
    readonly profileMappings: readonly LegacyProfileMapping[];
}

/** Atomic conversion failure that exposes no partial current network. */
export interface LegacyRoadNetworkAdapterFailure {
    readonly ok: false;
    readonly diagnostics: readonly LegacyAdapterDiagnostic[];
}

/** Discriminated result of adapting one legacy straight-only network. */
export type LegacyRoadNetworkAdapterResult =
    LegacyRoadNetworkAdapterSuccess | LegacyRoadNetworkAdapterFailure;

const DEFAULT_LEGACY_PROFILES: LegacyRoadProfileCatalog = Object.freeze({
    local: Object.freeze({
        id: 'local',
        label: 'Local road',
        directionalLaneCount: 1,
        totalLaneCount: 2,
        laneWidth: 0.6,
        width: 1.2,
        materialRole: 'road',
    }),
    wide: Object.freeze({
        id: 'wide',
        label: 'Wide road',
        directionalLaneCount: 2,
        totalLaneCount: 4,
        laneWidth: 0.6,
        width: 2.4,
        materialRole: 'road',
    }),
    highway: Object.freeze({
        id: 'highway',
        label: 'Highway',
        directionalLaneCount: 1,
        totalLaneCount: 2,
        laneWidth: 0.6,
        width: 1.2,
        materialRole: 'highway',
    }),
});

/** Converts a legacy network without mutating it or silently flattening curves. */
export function adaptLegacyRoadNetwork(
    legacyNetwork: LegacyRoadNetworkRecord,
    options: LegacyRoadNetworkAdapterOptions = {},
): LegacyRoadNetworkAdapterResult {
    const profileCatalog: LegacyRoadProfileCatalog =
        options.profiles ?? DEFAULT_LEGACY_PROFILES;
    const diagnostics: LegacyAdapterDiagnostic[] = [
        ...validateProfileCatalog(profileCatalog),
    ];
    const sortedNodes = sortEntries(legacyNetwork.nodes);
    const sortedSegments = sortEntries(legacyNetwork.segments);
    const currentNodes: Record<string, RoadNode> = {};
    const currentSegments: Record<string, RoadSegment> = {};
    const nodeMappings: LegacySourceIdMapping[] = [];
    const segmentMappings: LegacySourceIdMapping[] = [];
    const seenNodeIds = new Set<string>();
    const seenSegmentIds = new Set<string>();

    validateNodeRecords(
        sortedNodes,
        currentNodes,
        nodeMappings,
        seenNodeIds,
        diagnostics,
    );
    validateSegmentRecords(
        sortedSegments,
        legacyNetwork.nodes,
        profileCatalog,
        currentSegments,
        segmentMappings,
        seenSegmentIds,
        diagnostics,
    );

    if (diagnostics.length > 0) {
        return { ok: false, diagnostics };
    }

    const profileMappings: readonly LegacyProfileMapping[] =
        createProfileMappings(profileCatalog);
    const profiles: Record<string, RoadProfile> = Object.fromEntries(
        profileMappings.map((mapping) => [
            mapping.currentProfileId,
            mapping.geometry,
        ]),
    );
    return {
        ok: true,
        network: {
            nodes: currentNodes,
            segments: currentSegments,
            profiles,
        },
        idMappings: {
            nodeIds: nodeMappings,
            segmentIds: segmentMappings,
        },
        profileMappings,
    };
}

function validateNodeRecords(
    entries: readonly [string, LegacyRoadNodeRecord][],
    currentNodes: Record<string, RoadNode>,
    mappings: LegacySourceIdMapping[],
    seenNodeIds: Set<string>,
    diagnostics: LegacyAdapterDiagnostic[],
): void {
    for (const [recordKey, node] of entries) {
        const isNewNodeId: boolean = !seenNodeIds.has(node.id);
        if (node.id !== recordKey) {
            diagnostics.push(
                diagnostic(
                    'IDENTITY_MAPPING_CONFLICT',
                    `Node record key '${recordKey}' does not match node ID '${node.id}'.`,
                    'Node identity must be preserved without normalization.',
                    { nodeIds: [recordKey, node.id] },
                ),
            );
        }
        if (!isNewNodeId) {
            diagnostics.push(
                diagnostic(
                    'DUPLICATE_NODE_ID',
                    `Node ID '${node.id}' occurs more than once.`,
                    'Duplicate source node identities cannot be represented safely.',
                    { nodeIds: [node.id] },
                ),
            );
        }
        seenNodeIds.add(node.id);
        if (!isFlatFinitePosition(node.position)) {
            diagnostics.push(
                diagnostic(
                    'INVALID_COORDINATE',
                    `Node '${node.id}' has a non-finite position.`,
                    'The current source graph requires finite X and Z coordinates.',
                    { nodeIds: [node.id] },
                ),
            );
        } else if (node.position.y !== 0) {
            diagnostics.push(
                diagnostic(
                    'UNSUPPORTED_ELEVATION',
                    `Node '${node.id}' has elevation ${node.position.y}.`,
                    'The current WorldPoint contract stores only a flat X/Z plane.',
                    { nodeIds: [node.id] },
                ),
            );
        }
        if (node.id === recordKey && isNewNodeId) {
            currentNodes[node.id] = {
                id: node.id,
                position: { x: node.position.x, z: node.position.z },
            };
            mappings.push({ legacyId: node.id, currentId: node.id });
        }
    }
}

function validateSegmentRecords(
    entries: readonly [string, LegacyRoadSegmentRecord][],
    legacyNodes: Readonly<Record<string, LegacyRoadNodeRecord>>,
    profileCatalog: LegacyRoadProfileCatalog,
    currentSegments: Record<string, RoadSegment>,
    mappings: LegacySourceIdMapping[],
    seenSegmentIds: Set<string>,
    diagnostics: LegacyAdapterDiagnostic[],
): void {
    for (const [recordKey, segment] of entries) {
        if (segment.id !== recordKey) {
            diagnostics.push(
                diagnostic(
                    'IDENTITY_MAPPING_CONFLICT',
                    `Segment record key '${recordKey}' does not match segment ID '${segment.id}'.`,
                    'Segment identity must be preserved without normalization.',
                    { segmentIds: [recordKey, segment.id] },
                ),
            );
        }
        if (seenSegmentIds.has(segment.id)) {
            diagnostics.push(
                diagnostic(
                    'DUPLICATE_SEGMENT_ID',
                    `Segment ID '${segment.id}' occurs more than once.`,
                    'Duplicate source segment identities cannot be represented safely.',
                    { segmentIds: [segment.id] },
                ),
            );
        }
        seenSegmentIds.add(segment.id);
        validateSegmentEndpoints(segment, legacyNodes, diagnostics);
        validateSegmentGeometry(segment, diagnostics);
        const profileId = resolveProfileId(
            segment,
            profileCatalog,
            diagnostics,
        );
        if (segment.id === recordKey && profileId !== undefined) {
            currentSegments[segment.id] = {
                id: segment.id,
                startNodeId: segment.startNodeId,
                endNodeId: segment.endNodeId,
                profileId,
                ...(segment.geometry?.kind === 'cubic-bezier'
                    ? {
                          geometry: {
                              kind: 'cubic-bezier' as const,
                              startControl: {
                                  x: segment.geometry.startControl.x,
                                  z: segment.geometry.startControl.z,
                              },
                              endControl: {
                                  x: segment.geometry.endControl.x,
                                  z: segment.geometry.endControl.z,
                              },
                          },
                      }
                    : {}),
            };
            mappings.push({ legacyId: segment.id, currentId: segment.id });
        }
    }
}

function validateSegmentEndpoints(
    segment: LegacyRoadSegmentRecord,
    nodes: Readonly<Record<string, LegacyRoadNodeRecord>>,
    diagnostics: LegacyAdapterDiagnostic[],
): void {
    for (const nodeId of [segment.startNodeId, segment.endNodeId]) {
        if (nodes[nodeId] === undefined) {
            diagnostics.push(
                diagnostic(
                    'MISSING_NODE',
                    `Segment '${segment.id}' references missing node '${nodeId}'.`,
                    'Every segment endpoint must resolve to a source node.',
                    { nodeIds: [nodeId], segmentIds: [segment.id] },
                ),
            );
        }
    }
}

function validateSegmentGeometry(
    segment: LegacyRoadSegmentRecord,
    diagnostics: LegacyAdapterDiagnostic[],
): void {
    if (segment.geometry?.kind !== 'cubic-bezier') {
        return;
    }
    const controls = [
        segment.geometry.startControl,
        segment.geometry.endControl,
    ];
    for (const control of controls) {
        if (!isFlatFinitePosition(control)) {
            diagnostics.push(
                diagnostic(
                    'INVALID_COORDINATE',
                    `Segment '${segment.id}' has a non-finite cubic control.`,
                    'Cubic controls must contain finite X, Y and Z coordinates.',
                    { segmentIds: [segment.id] },
                    {
                        kind: 'cubic-bezier',
                        startControl: copyLegacyPosition(
                            segment.geometry.startControl,
                        ),
                        endControl: copyLegacyPosition(
                            segment.geometry.endControl,
                        ),
                    },
                ),
            );
            return;
        }
        if (control.y !== 0) {
            diagnostics.push(
                diagnostic(
                    'UNSUPPORTED_ELEVATION',
                    `Segment '${segment.id}' has cubic control elevation ${control.y}.`,
                    'The current cubic source contract is planar and does not silently project controls to X/Z.',
                    { segmentIds: [segment.id] },
                    {
                        kind: 'cubic-bezier',
                        startControl: copyLegacyPosition(
                            segment.geometry.startControl,
                        ),
                        endControl: copyLegacyPosition(
                            segment.geometry.endControl,
                        ),
                    },
                ),
            );
            return;
        }
    }
}

function resolveProfileId(
    segment: LegacyRoadSegmentRecord,
    profileCatalog: LegacyRoadProfileCatalog,
    diagnostics: LegacyAdapterDiagnostic[],
): LegacyRoadProfileId | undefined {
    if (segment.profileId !== undefined) {
        if (!isLegacyProfileId(segment.profileId)) {
            diagnostics.push(
                diagnostic(
                    'UNKNOWN_PROFILE',
                    `Segment '${segment.id}' references unknown profile '${segment.profileId}'.`,
                    'Unknown profile identities must not be silently mapped to local.',
                    {
                        segmentIds: [segment.id],
                        profileIds: [segment.profileId],
                    },
                ),
            );
            return undefined;
        }
        if (profileCatalog[segment.profileId] === undefined) {
            diagnostics.push(
                diagnostic(
                    'MISSING_PROFILE_DEFINITION',
                    `Profile '${segment.profileId}' is not present in the legacy catalog.`,
                    'A referenced profile must have a complete source definition.',
                    {
                        segmentIds: [segment.id],
                        profileIds: [segment.profileId],
                    },
                ),
            );
            return undefined;
        }
        validateExplicitType(segment, diagnostics);
        return segment.profileId;
    }
    if (segment.type === undefined) {
        diagnostics.push(
            diagnostic(
                'MISSING_PROFILE_REFERENCE',
                `Segment '${segment.id}' has neither profileId nor legacy type.`,
                'A segment must identify a profile explicitly or through a known legacy type.',
                { segmentIds: [segment.id] },
            ),
        );
        return undefined;
    }
    if (!isLegacyRoadType(segment.type)) {
        diagnostics.push(
            diagnostic(
                'UNKNOWN_ROAD_TYPE',
                `Segment '${segment.id}' references unknown road type '${segment.type}'.`,
                'Unknown legacy types must not be silently mapped to local.',
                { segmentIds: [segment.id] },
            ),
        );
        return undefined;
    }
    const profileId: LegacyRoadProfileId =
        segment.type === 'highway' ? 'highway' : 'local';
    if (profileCatalog[profileId] === undefined) {
        diagnostics.push(
            diagnostic(
                'MISSING_PROFILE_DEFINITION',
                `Fallback profile '${profileId}' is not present in the legacy catalog.`,
                'A resolved profile must have a complete source definition.',
                { segmentIds: [segment.id], profileIds: [profileId] },
            ),
        );
        return undefined;
    }
    return profileId;
}

function validateExplicitType(
    segment: LegacyRoadSegmentRecord,
    diagnostics: LegacyAdapterDiagnostic[],
): void {
    if (segment.type === undefined) {
        return;
    }
    if (!isLegacyRoadType(segment.type)) {
        diagnostics.push(
            diagnostic(
                'UNKNOWN_ROAD_TYPE',
                `Segment '${segment.id}' references unknown road type '${segment.type}'.`,
                'Unknown legacy types cannot accompany an explicit profile identity.',
                { segmentIds: [segment.id] },
            ),
        );
        return;
    }
    if (segment.type === 'street') {
        return;
    }
    const fallbackProfileId: LegacyRoadProfileId =
        segment.type === 'highway' ? 'highway' : 'local';
    if (segment.profileId !== fallbackProfileId) {
        diagnostics.push(
            diagnostic(
                'INCONSISTENT_PROFILE_REFERENCE',
                `Segment '${segment.id}' combines profile '${segment.profileId}' with type '${segment.type}'.`,
                'Explicit profile identity may override the legacy street alias, but named profile and type identities must agree.',
                {
                    segmentIds: [segment.id],
                    profileIds: [segment.profileId ?? fallbackProfileId],
                },
            ),
        );
    }
}

function validateProfileCatalog(
    profileCatalog: LegacyRoadProfileCatalog,
): readonly LegacyAdapterDiagnostic[] {
    const diagnostics: LegacyAdapterDiagnostic[] = [];
    const seenProfileIds = new Set<string>();
    for (const [recordKey, profile] of sortEntries(profileCatalog)) {
        if (!isLegacyProfileId(recordKey)) {
            diagnostics.push(
                diagnostic(
                    'UNKNOWN_PROFILE',
                    `Profile catalog contains unknown identity '${recordKey}'.`,
                    'Only the three source-grounded legacy profile identities are supported by M1.',
                    { profileIds: [recordKey] },
                ),
            );
        }
        if (seenProfileIds.has(profile.id)) {
            diagnostics.push(
                diagnostic(
                    'DUPLICATE_PROFILE_ID',
                    `Profile ID '${profile.id}' occurs more than once.`,
                    'Profile identity must map to exactly one definition.',
                    { profileIds: [profile.id] },
                ),
            );
        }
        seenProfileIds.add(profile.id);
        if (profile.id !== recordKey) {
            diagnostics.push(
                diagnostic(
                    'IDENTITY_MAPPING_CONFLICT',
                    `Profile record key '${recordKey}' does not match profile ID '${profile.id}'.`,
                    'Profile identity must be preserved without normalization.',
                    { profileIds: [recordKey, profile.id] },
                ),
            );
        }
        if (!Number.isFinite(profile.width) || profile.width <= 0) {
            diagnostics.push(
                diagnostic(
                    'INVALID_PROFILE_WIDTH',
                    `Profile '${profile.id}' has invalid width ${profile.width}.`,
                    'The current compiler requires a finite positive full pavement width.',
                    { profileIds: [profile.id] },
                ),
            );
        }
        if (
            !Number.isFinite(profile.laneWidth) ||
            profile.laneWidth <= 0 ||
            !Number.isInteger(profile.directionalLaneCount) ||
            profile.directionalLaneCount <= 0 ||
            !Number.isInteger(profile.totalLaneCount) ||
            profile.totalLaneCount <= 0
        ) {
            diagnostics.push(
                diagnostic(
                    'INVALID_PROFILE_METADATA',
                    `Profile '${profile.id}' has invalid lane metadata.`,
                    'Lane metadata is preserved for later migration and must remain finite and positive.',
                    { profileIds: [profile.id] },
                ),
            );
        }
        if (
            Number.isFinite(profile.width) &&
            Number.isFinite(profile.laneWidth) &&
            Math.abs(
                profile.width - profile.laneWidth * profile.totalLaneCount,
            ) > PROFILE_WIDTH_EPSILON
        ) {
            diagnostics.push(
                diagnostic(
                    'INVALID_PROFILE_WIDTH',
                    `Profile '${profile.id}' width does not match its lane metadata.`,
                    'Legacy width is the full pavement width derived from lane width and total lane count.',
                    { profileIds: [profile.id] },
                ),
            );
        }
    }
    for (const profileId of LEGACY_PROFILE_IDS) {
        if (profileCatalog[profileId] === undefined) {
            diagnostics.push(
                diagnostic(
                    'MISSING_PROFILE_DEFINITION',
                    `Profile catalog is missing '${profileId}'.`,
                    'M1 preserves the complete legacy profile registry explicitly.',
                    { profileIds: [profileId] },
                ),
            );
        }
    }
    return diagnostics;
}

function createProfileMappings(
    profileCatalog: LegacyRoadProfileCatalog,
): readonly LegacyProfileMapping[] {
    return LEGACY_PROFILE_IDS.map((profileId) => {
        const profile: LegacyRoadProfileDefinition = profileCatalog[profileId];
        return {
            legacyProfileId: profileId,
            currentProfileId: profileId,
            geometry: { id: profileId, width: profile.width },
            metadata: {
                id: profileId,
                label: profile.label,
                directionalLaneCount: profile.directionalLaneCount,
                totalLaneCount: profile.totalLaneCount,
                laneWidth: profile.laneWidth,
                materialRole: profile.materialRole,
            },
        };
    });
}

function isFlatFinitePosition(position: LegacyWorldPosition): boolean {
    return (
        Number.isFinite(position.x) &&
        Number.isFinite(position.y) &&
        Number.isFinite(position.z)
    );
}

function copyLegacyPosition(
    position: LegacyWorldPosition,
): LegacyWorldPosition {
    return { x: position.x, y: position.y, z: position.z };
}

function isLegacyProfileId(value: string): value is LegacyRoadProfileId {
    return (LEGACY_PROFILE_IDS as readonly string[]).includes(value);
}

function isLegacyRoadType(value: string): value is LegacyRoadType {
    return (LEGACY_ROAD_TYPES as readonly string[]).includes(value);
}

function sortEntries<T>(
    records: Readonly<Record<string, T>>,
): readonly [string, T][] {
    return Object.entries(records).sort(([first], [second]) =>
        first.localeCompare(second),
    );
}

function diagnostic(
    code: LegacyAdapterDiagnosticCode,
    message: string,
    explanation: string,
    subject: LegacyAdapterDiagnosticSubject,
    cubicGeometry?: UnsupportedCubicGeometryMetadata,
): LegacyAdapterDiagnostic {
    return { code, message, explanation, subject, cubicGeometry };
}
