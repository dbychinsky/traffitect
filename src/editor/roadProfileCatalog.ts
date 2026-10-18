import type { RoadProfile } from '#/geometry/roadGeometryTypes';

export const ROAD_PROFILE_OPTIONS: readonly RoadProfile[] = [
    { id: 'local', width: 2 },
    { id: 'wide', width: 4 },
];

/** Returns the bounded profile catalog used by the Phase 4.1 editor. */
export function createEditorProfiles(): Readonly<Record<string, RoadProfile>> {
    return Object.fromEntries(
        ROAD_PROFILE_OPTIONS.map((profile) => [profile.id, profile]),
    );
}
