import type { ReactElement } from 'react';
import { ROAD_PROFILE_OPTIONS } from '#/editor/roadProfileCatalog';
import type { GeometryDiagnosticCode } from '#/geometry/roadGeometryTypes';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './RoadToolPanel.module.css';

/** Provides compact road construction, upgrade, and editing controls. */
export function RoadToolPanel(): ReactElement {
    const activeTool = useRoadEditorStore((state) => state.activeTool);
    const sourceProfileId = useRoadEditorStore(
        (state) => state.sourceProfileId,
    );
    const upgradeProfileId = useRoadEditorStore(
        (state) => state.upgradeProfileId,
    );
    const constructionStart = useRoadEditorStore(
        (state) => state.constructionStart,
    );
    const network = useRoadEditorStore((state) => state.network);
    const compiledGeometry = useRoadEditorStore(
        (state) => state.compiledGeometry,
    );
    const lastAttempt = useRoadEditorStore((state) => state.lastAttempt);
    const lastHistoryFailure = useRoadEditorStore(
        (state) => state.lastHistoryFailure,
    );
    const selectedSegmentId = useRoadEditorStore(
        (state) => state.selectedSegmentId,
    );
    const selectTool = useRoadEditorStore((state) => state.selectTool);
    const selectSourceProfile = useRoadEditorStore(
        (state) => state.selectSourceProfile,
    );
    const selectUpgradeProfile = useRoadEditorStore(
        (state) => state.selectUpgradeProfile,
    );
    const clearSelection = useRoadEditorStore((state) => state.clearSelection);
    const deleteSelectedRoad = useRoadEditorStore(
        (state) => state.deleteSelectedRoad,
    );
    const cancelConstruction = useRoadEditorStore(
        (state) => state.cancelConstruction,
    );
    const region = useRoadEditorStore((state) => state.region);
    const selectedSegment =
        selectedSegmentId === undefined
            ? undefined
            : network.segments[selectedSegmentId];
    const selectedProfile =
        selectedSegment === undefined
            ? undefined
            : network.profiles[selectedSegment.profileId];
    const rejection =
        lastAttempt?.status === 'rejected'
            ? lastAttempt.diagnostics[0]
            : undefined;
    const status = constructionStart
        ? 'Click a second point to finish'
        : activeTool === 'road'
          ? 'Click the ground to start'
          : activeTool === 'upgrade'
            ? 'Choose a profile, then click a road'
            : selectedSegmentId === undefined
              ? 'Click a road to edit it'
              : 'Road selected';

    return (
        <aside className={styles.root} aria-label="Road editor">
            <div className={styles.eyebrow}>Roads</div>
            <h2 className={styles.title}>Road editor</h2>
            <div
                className={styles.modeGroup}
                role="group"
                aria-label="Road editor modes"
            >
                <button
                    className={`${styles.modeButton} ${activeTool === 'road' ? styles.selected : ''}`}
                    type="button"
                    aria-pressed={activeTool === 'road'}
                    onClick={() => selectTool('road')}
                >
                    Build
                </button>
                <button
                    className={`${styles.modeButton} ${activeTool === 'upgrade' ? styles.selected : ''}`}
                    type="button"
                    aria-pressed={activeTool === 'upgrade'}
                    onClick={() => selectTool('upgrade')}
                >
                    Upgrade
                </button>
                <button
                    className={`${styles.modeButton} ${activeTool === 'select' ? styles.selected : ''}`}
                    type="button"
                    aria-pressed={activeTool === 'select'}
                    onClick={() => selectTool('select')}
                >
                    Edit
                </button>
            </div>
            {activeTool === 'road' && (
                <label className={styles.profileLabel}>
                    Road type
                    <select
                        aria-label="Road profile"
                        value={sourceProfileId}
                        onChange={(event) =>
                            selectSourceProfile(event.target.value)
                        }
                    >
                        {ROAD_PROFILE_OPTIONS.map((profile) => (
                            <option key={profile.id} value={profile.id}>
                                {profileName(profile.id)} / {profile.width} m
                            </option>
                        ))}
                    </select>
                </label>
            )}
            {activeTool === 'upgrade' && (
                <label className={styles.profileLabel}>
                    Upgrade to
                    <select
                        aria-label="Upgrade target profile"
                        value={upgradeProfileId}
                        onChange={(event) =>
                            selectUpgradeProfile(event.target.value)
                        }
                    >
                        {ROAD_PROFILE_OPTIONS.map((profile) => (
                            <option key={profile.id} value={profile.id}>
                                {profileName(profile.id)} / {profile.width} m
                            </option>
                        ))}
                    </select>
                </label>
            )}
            <p className={styles.status} role="status">
                {status}
            </p>
            {region.status === 'loading' && (
                <p className={styles.regionStatus} role="status">
                    Loading {region.regionId ?? 'authored region'}...
                </p>
            )}
            {region.status === 'ready' && (
                <p className={styles.regionStatus} role="status">
                    {region.regionId} / {region.loadedSegmentCount} roads
                </p>
            )}
            {constructionStart !== undefined && (
                <button
                    className={styles.cancelButton}
                    type="button"
                    onClick={cancelConstruction}
                >
                    Cancel
                </button>
            )}
            {activeTool === 'select' &&
                selectedSegment !== undefined &&
                selectedProfile !== undefined && (
                    <section
                        className={styles.selection}
                        aria-label="Selected road"
                    >
                        <div className={styles.selectionHeader}>
                            <span>Selected road</span>
                            <button type="button" onClick={clearSelection}>
                                Clear
                            </button>
                        </div>
                        <strong>{selectedSegment.id}</strong>
                        <div className={styles.profileReadout}>
                            <span>Profile</span>
                            <strong>
                                {profileName(selectedProfile.id)} /{' '}
                                {selectedProfile.width} m
                            </strong>
                        </div>
                        <button
                            className={styles.deleteButton}
                            type="button"
                            onClick={deleteSelectedRoad}
                        >
                            Delete road
                        </button>
                    </section>
                )}
            <div className={styles.metrics}>
                <span>{Object.keys(network.segments).length} roads</span>
                <span>{compiledGeometry?.junctions.length ?? 0} junctions</span>
            </div>
            {rejection !== undefined && (
                <div className={styles.diagnostic} role="alert">
                    {briefDiagnostic(rejection.code)}
                </div>
            )}
            {region.status === 'rejected' && (
                <div className={styles.diagnostic} role="alert">
                    Region could not be loaded.
                </div>
            )}
            {lastHistoryFailure !== undefined && (
                <div className={styles.diagnostic} role="alert">
                    Road edit could not be restored.
                </div>
            )}
        </aside>
    );
}

function profileName(profileId: string): string {
    return profileId === 'local' ? 'Local road' : 'Wide road';
}

function briefDiagnostic(code: GeometryDiagnosticCode): string {
    switch (code) {
        case 'ZERO_LENGTH_SEGMENT':
            return 'Road needs two different points.';
        case 'DUPLICATE_SEGMENT':
            return 'That road already exists.';
        case 'UNKNOWN_PROFILE':
        case 'INVALID_PROFILE':
            return 'Choose a valid road profile.';
        case 'COVERAGE_MISSING':
        case 'COVERAGE_ADDED':
        case 'PARTITION_MISMATCH':
        case 'TRIANGULATION_FAILED':
        case 'TRIANGLE_AREA_MISMATCH':
        case 'DEGENERATE_TRIANGLE':
            return 'Road geometry could not be accepted.';
        default:
            return 'Road could not be built.';
    }
}
