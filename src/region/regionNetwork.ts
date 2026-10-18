import {
    adaptLegacyRoadNetwork,
    type LegacyAdapterDiagnostic,
    type LegacyProfileMetadata,
    type LegacyRoadNetworkAdapterSuccess,
    type LegacyRoadProfileId,
} from '#/geometry/legacyRoadNetworkAdapter';
import type { RoadNetwork, RoadProfile } from '#/geometry/roadGeometryTypes';
import { createEditorProfiles } from '#/editor/roadProfileCatalog';
import type { AuthoredRegionDefinition } from '#/region/regionDefinition';

/** A legacy profile binding scoped away from current editor profile IDs. */
export interface RegionProfileBinding {
    readonly legacyProfileId: LegacyRoadProfileId;
    readonly regionProfileId: string;
    readonly metadata: LegacyProfileMetadata;
    readonly width: number;
}

/** A namespaced source network ready for current editor initialization. */
export interface RegionNetworkSuccess {
    readonly ok: true;
    readonly network: RoadNetwork;
    readonly profileBindings: readonly RegionProfileBinding[];
    readonly source: LegacyRoadNetworkAdapterSuccess;
}

/** A region adapter failure before compiler initialization. */
export interface RegionNetworkFailure {
    readonly ok: false;
    readonly diagnostics: readonly LegacyAdapterDiagnostic[];
}

/** Converts authored region source data into a collision-safe editor network. */
export function createRegionNetwork(
    region: AuthoredRegionDefinition,
): RegionNetworkSuccess | RegionNetworkFailure {
    const source = adaptLegacyRoadNetwork(region.sourceNetwork);
    if (!source.ok) {
        return source;
    }
    const profileBindings = source.profileMappings.map((mapping) => ({
        legacyProfileId: mapping.legacyProfileId,
        regionProfileId: createRegionProfileId(
            region.id,
            mapping.legacyProfileId,
        ),
        metadata: mapping.metadata,
        width: mapping.geometry.width,
    }));
    const profileIdByLegacyId: Readonly<Record<string, string>> =
        Object.fromEntries(
            profileBindings.map((binding) => [
                binding.legacyProfileId,
                binding.regionProfileId,
            ]),
        );
    const profiles: Record<string, RoadProfile> = {
        ...createEditorProfiles(),
        ...Object.fromEntries(
            profileBindings.map((binding) => [
                binding.regionProfileId,
                {
                    id: binding.regionProfileId,
                    width: binding.width,
                },
            ]),
        ),
    };
    const segments = Object.fromEntries(
        Object.values(source.network.segments).map((segment) => [
            segment.id,
            {
                ...segment,
                profileId:
                    profileIdByLegacyId[segment.profileId] ?? segment.profileId,
            },
        ]),
    );
    return {
        ok: true,
        network: {
            nodes: Object.fromEntries(
                Object.values(source.network.nodes).map((node) => [
                    node.id,
                    { ...node, position: { ...node.position } },
                ]),
            ),
            segments,
            profiles,
            identity: { networkId: region.id },
        },
        profileBindings,
        source,
    };
}

function createRegionProfileId(
    regionId: string,
    legacyProfileId: LegacyRoadProfileId,
): string {
    return `${regionId}:legacy:${legacyProfileId}`;
}
