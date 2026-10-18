import type { ReactElement } from 'react';
import { ROAD_PROFILE_OPTIONS } from '#/editor/roadProfileCatalog';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './RoadToolPanel.module.css';

/** Provides the minimal tool selection and live editor diagnostics. */
export function RoadToolPanel(): ReactElement {
    const activeTool = useRoadEditorStore((state) => state.activeTool);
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
    const selectUpgradeProfile = useRoadEditorStore(
        (state) => state.selectUpgradeProfile,
    );
    const clearSelection = useRoadEditorStore((state) => state.clearSelection);
    const deleteSelectedRoad = useRoadEditorStore(
        (state) => state.deleteSelectedRoad,
    );
    const canUndo = useRoadEditorStore((state) => state.past.length > 0);
    const canRedo = useRoadEditorStore((state) => state.future.length > 0);
    const undo = useRoadEditorStore((state) => state.undo);
    const redo = useRoadEditorStore((state) => state.redo);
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
    const status = constructionStart
        ? 'Click a second point to finish'
        : activeTool === 'road'
          ? 'Click the ground to start'
          : activeTool === 'upgrade'
            ? 'Choose a target profile, then click a road'
            : selectedSegmentId === undefined
              ? 'Click a road to select it'
              : 'Road selected';
    const rejection =
        lastAttempt?.status === 'rejected'
            ? lastAttempt.diagnostics[0]
            : undefined;

    return (
        <aside className={styles.root} aria-label="Road editor">
            <div className={styles.eyebrow}>Build</div>
            <h2 className={styles.title}>Road tool</h2>
            <button
                className={`${styles.toolButton} ${activeTool === 'road' ? styles.selected : ''}`}
                type="button"
                aria-pressed={activeTool === 'road'}
                onClick={() => selectTool('road')}
            >
                <span className={styles.toolIcon} aria-hidden="true">
                    +
                </span>
                <span>
                    <strong>Road</strong>
                    <small>Local profile / 2.0 m</small>
                </span>
            </button>
            <button
                className={`${styles.selectButton} ${activeTool === 'select' ? styles.selected : ''}`}
                type="button"
                aria-pressed={activeTool === 'select'}
                onClick={() => selectTool('select')}
            >
                Select road
            </button>
            <button
                className={`${styles.selectButton} ${activeTool === 'upgrade' ? styles.selected : ''}`}
                type="button"
                aria-pressed={activeTool === 'upgrade'}
                onClick={() => selectTool('upgrade')}
            >
                Upgrade road
            </button>
            {activeTool === 'upgrade' && (
                <label className={styles.profileLabel}>
                    Target profile
                    <select
                        aria-label="Upgrade target profile"
                        value={upgradeProfileId}
                        onChange={(event) =>
                            selectUpgradeProfile(event.target.value)
                        }
                    >
                        {ROAD_PROFILE_OPTIONS.map((profile) => (
                            <option key={profile.id} value={profile.id}>
                                {profile.id} / {profile.width} m
                            </option>
                        ))}
                    </select>
                </label>
            )}
            <div className={styles.historyControls} aria-label="Edit history">
                <button
                    className={styles.historyButton}
                    type="button"
                    onClick={undo}
                    disabled={!canUndo}
                    aria-label="Undo last road edit"
                    title="Undo (Ctrl+Z / Cmd+Z)"
                >
                    Undo
                </button>
                <button
                    className={styles.historyButton}
                    type="button"
                    onClick={redo}
                    disabled={!canRedo}
                    aria-label="Redo last road edit"
                    title="Redo (Ctrl+Shift+Z / Ctrl+Y)"
                >
                    Redo
                </button>
            </div>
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
                    {region.regionId} loaded / {region.loadedSegmentCount} roads
                </p>
            )}
            {constructionStart !== undefined && (
                <button
                    className={styles.cancelButton}
                    type="button"
                    onClick={cancelConstruction}
                >
                    Cancel construction
                </button>
            )}
            {selectedSegment !== undefined && selectedProfile !== undefined && (
                <section
                    className={styles.selection}
                    aria-label="Selected road"
                >
                    <div className={styles.selectionHeader}>
                        <span>Selected source road</span>
                        <button type="button" onClick={clearSelection}>
                            Clear
                        </button>
                    </div>
                    <strong>{selectedSegment.id}</strong>
                    <div className={styles.profileReadout}>
                        <span>Profile</span>
                        <strong>
                            {selectedProfile.id} / {selectedProfile.width} m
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
                    <strong>{rejection.code}</strong>
                    <span>{rejection.message}</span>
                </div>
            )}
            {region.status === 'rejected' &&
                region.diagnostics[0] !== undefined && (
                    <div className={styles.diagnostic} role="alert">
                        <strong>{region.diagnostics[0].code}</strong>
                        <span>{region.diagnostics[0].message}</span>
                    </div>
                )}
            {lastHistoryFailure !== undefined && (
                <div className={styles.diagnostic} role="alert">
                    <strong>HISTORY_RESTORE_FAILED</strong>
                    <span>{lastHistoryFailure.message}</span>
                </div>
            )}
        </aside>
    );
}
