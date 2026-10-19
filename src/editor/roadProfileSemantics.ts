/** The visual material categories supported by the road presentation layer. */
export type RoadMaterialRole = 'road' | 'highway';

/** The marking layout selected from a profile's lane semantics. */
export type RoadMarkingPolicy = 'two-lane' | 'four-lane';

/** Lane and material metadata kept separate from compiler pavement width. */
export interface RoadProfileSemantics {
    readonly semanticId: 'local' | 'wide' | 'highway';
    readonly label: string;
    readonly directionalLaneCount: number;
    readonly totalLaneCount: number;
    readonly laneWidth: number;
    readonly width: number;
    readonly materialRole: RoadMaterialRole;
    readonly markingPolicy: RoadMarkingPolicy;
}

const CURRENT_PROFILE_SEMANTICS: Readonly<
    Record<'local' | 'wide', RoadProfileSemantics>
> = Object.freeze({
    local: Object.freeze({
        semanticId: 'local',
        label: 'Local road',
        directionalLaneCount: 1,
        totalLaneCount: 2,
        laneWidth: 1,
        width: 2,
        materialRole: 'road',
        markingPolicy: 'two-lane',
    }),
    wide: Object.freeze({
        semanticId: 'wide',
        label: 'Wide road',
        directionalLaneCount: 2,
        totalLaneCount: 4,
        laneWidth: 1,
        width: 4,
        materialRole: 'road',
        markingPolicy: 'four-lane',
    }),
});

const LEGACY_PROFILE_SEMANTICS: Readonly<
    Record<'local' | 'wide' | 'highway', RoadProfileSemantics>
> = Object.freeze({
    local: Object.freeze({
        semanticId: 'local',
        label: 'Local road',
        directionalLaneCount: 1,
        totalLaneCount: 2,
        laneWidth: 0.6,
        width: 1.2,
        materialRole: 'road',
        markingPolicy: 'two-lane',
    }),
    wide: Object.freeze({
        semanticId: 'wide',
        label: 'Wide road',
        directionalLaneCount: 2,
        totalLaneCount: 4,
        laneWidth: 0.6,
        width: 2.4,
        materialRole: 'road',
        markingPolicy: 'four-lane',
    }),
    highway: Object.freeze({
        semanticId: 'highway',
        label: 'Highway',
        directionalLaneCount: 1,
        totalLaneCount: 2,
        laneWidth: 0.6,
        width: 1.2,
        materialRole: 'highway',
        markingPolicy: 'two-lane',
    }),
});

/** Resolves current and namespaced Region 01 profile IDs to presentation semantics. */
export function resolveRoadProfileSemantics(
    profileId: string,
): RoadProfileSemantics | undefined {
    const legacySemanticId = getLegacySemanticId(profileId);
    if (legacySemanticId !== undefined) {
        return LEGACY_PROFILE_SEMANTICS[legacySemanticId];
    }
    if (profileId === 'local' || profileId === 'wide') {
        return CURRENT_PROFILE_SEMANTICS[profileId];
    }
    return undefined;
}

function getLegacySemanticId(
    profileId: string,
): 'local' | 'wide' | 'highway' | undefined {
    const prefix = 'region-01:legacy:';
    if (!profileId.startsWith(prefix)) {
        return undefined;
    }
    const semanticId = profileId.slice(prefix.length);
    return semanticId === 'local' ||
        semanticId === 'wide' ||
        semanticId === 'highway'
        ? semanticId
        : undefined;
}
