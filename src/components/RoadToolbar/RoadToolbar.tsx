import { useEffect, type ReactElement } from 'react';
import {
    useRoadEditorStore,
    type CrosswalkEditMode,
    type RoadShape,
    type TrafficSignEditMode,
} from '#/state/roadEditorStore';
import {
    getRoadProfileWithDirection,
    isOneWayRoadProfile,
    type RoadProfile,
    type RoadDraft,
} from '#/roads/model';
import { RoadOptionButton } from '#/components/RoadToolbar/RoadOptionButton';
import { SnappingControl } from '#/components/RoadToolbar/SnappingControl';
import { ToolbarSectionHeader } from '#/components/RoadToolbar/ToolbarSectionHeader';
import styles from './RoadToolbar.module.css';

/**
 * Shows the road construction tools, settings, editing, and history.
 */
export function RoadToolbar(): ReactElement {
    const activateRoadTool: () => void = useRoadEditorStore(
        (state) => state.activateRoadTool,
    );
    const cancelRoad: () => void = useRoadEditorStore(
        (state) => state.cancelRoad,
    );
    const deactivateRoadTool: () => void = useRoadEditorStore(
        (state) => state.deactivateRoadTool,
    );
    const draft: RoadDraft | null = useRoadEditorStore((state) => state.draft);
    const finishRoad: () => void = useRoadEditorStore(
        (state) => state.finishRoad,
    );
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const isRoadRemovalToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadRemovalToolActive,
    );
    const canRedo: boolean = useRoadEditorStore(
        (state) => state.redoStack.length > 0,
    );
    const redo: () => void = useRoadEditorStore((state) => state.redo);
    const canUndo: boolean = useRoadEditorStore(
        (state) => state.undoStack.length > 0,
    );
    const isRoadMagnetEnabled: boolean = useRoadEditorStore(
        (state) => state.isRoadMagnetEnabled,
    );
    const selectedRoadProfile: RoadProfile = useRoadEditorStore(
        (state) => state.selectedRoadProfile,
    );
    const selectedRoadShape: RoadShape = useRoadEditorStore(
        (state) => state.selectedRoadShape,
    );
    const toggleOneWayRoad: () => void = useRoadEditorStore(
        (state) => state.toggleOneWayRoad,
    );
    const selectRoadRemovalTool: () => void = useRoadEditorStore(
        (state) => state.selectRoadRemovalTool,
    );
    const selectTrafficSignMode: (mode: TrafficSignEditMode | null) => void =
        useRoadEditorStore((state) => state.selectTrafficSignMode);
    const trafficSignEditMode: TrafficSignEditMode | null = useRoadEditorStore(
        (state) => state.trafficSignEditMode,
    );
    const crosswalkEditMode: CrosswalkEditMode | null = useRoadEditorStore(
        (state) => state.crosswalkEditMode,
    );
    const selectCrosswalkEditMode: (mode: CrosswalkEditMode | null) => void =
        useRoadEditorStore((state) => state.selectCrosswalkEditMode);
    const selectRoadTool: (profile: RoadProfile, shape: RoadShape) => void =
        useRoadEditorStore((state) => state.selectRoadTool);
    const setRoadMagnetEnabled: (isEnabled: boolean) => void =
        useRoadEditorStore((state) => state.setRoadMagnetEnabled);
    const undo: () => void = useRoadEditorStore((state) => state.undo);

    useRoadKeyboardControls(
        isRoadToolActive ||
            isRoadRemovalToolActive ||
            trafficSignEditMode !== null ||
            crosswalkEditMode !== null,
        isRoadToolActive,
        isRoadRemovalToolActive,
        draft !== null,
        selectedRoadShape,
        activateRoadTool,
        deactivateRoadTool,
        finishRoad,
        cancelRoad,
        undo,
        redo,
        selectTrafficSignMode,
        selectCrosswalkEditMode,
    );

    return (
        <section
            aria-label="Road construction tools"
            className={`${styles.root} road-toolbar`}
        >
            <h2 className={styles.title}>Road tools</h2>
            <div className={`${styles.group} ${styles.roadTypeGroup}`}>
                <ToolbarSectionHeader icon="road-type" title="Road type" />
                <div className={styles.roadTypeOptions}>
                    <RoadOptionButton
                        isActive={
                            selectedRoadProfile === 'one-way-one-lane' &&
                            selectedRoadShape === 'straight'
                        }
                        ariaLabel="Straight one-lane road"
                        icon="one-way"
                        onClick={() =>
                            selectRoadTool('one-way-one-lane', 'straight')
                        }
                    />
                    <RoadOptionButton
                        isActive={
                            selectedRoadProfile === 'one-way-one-lane' &&
                            selectedRoadShape === 'curved'
                        }
                        ariaLabel="Curved one-lane road"
                        icon="curved"
                        onClick={() =>
                            selectRoadTool('one-way-one-lane', 'curved')
                        }
                    />
                    <RoadOptionButton
                        isActive={isRoadToolSelected(
                            selectedRoadProfile,
                            selectedRoadShape,
                            'two-lane',
                            'straight',
                        )}
                        ariaLabel="Straight two-lane road"
                        icon="straight"
                        onClick={() => selectRoadTool('two-lane', 'straight')}
                    />
                    <RoadOptionButton
                        isActive={isRoadToolSelected(
                            selectedRoadProfile,
                            selectedRoadShape,
                            'two-lane',
                            'curved',
                        )}
                        ariaLabel="Curved two-lane road"
                        icon="curved"
                        onClick={() => selectRoadTool('two-lane', 'curved')}
                    />
                    <RoadOptionButton
                        isActive={isRoadToolSelected(
                            selectedRoadProfile,
                            selectedRoadShape,
                            'four-lane',
                            'straight',
                        )}
                        ariaLabel="Straight four-lane road"
                        icon="straight-four"
                        onClick={() => selectRoadTool('four-lane', 'straight')}
                    />
                    <RoadOptionButton
                        isActive={isRoadToolSelected(
                            selectedRoadProfile,
                            selectedRoadShape,
                            'four-lane',
                            'curved',
                        )}
                        ariaLabel="Curved four-lane road"
                        icon="curved-four"
                        onClick={() => selectRoadTool('four-lane', 'curved')}
                    />
                </div>
            </div>
            <div className={styles.group}>
                <ToolbarSectionHeader icon="settings" title="Settings" />
                <div className={styles.directionOptions}>
                    <RoadOptionButton
                        isActive={!isOneWayRoadProfile(selectedRoadProfile)}
                        ariaLabel="Two-way road"
                        icon="two-way"
                        onClick={() => {
                            if (isOneWayRoadProfile(selectedRoadProfile)) {
                                toggleOneWayRoad();
                            }
                        }}
                    />
                    <RoadOptionButton
                        isActive={isOneWayRoadProfile(selectedRoadProfile)}
                        ariaLabel="One-way road"
                        isDisabled={selectedRoadProfile === 'one-way-one-lane'}
                        icon="arrow-right"
                        onClick={toggleOneWayRoad}
                    />
                </div>
                <SnappingControl
                    enabled={isRoadMagnetEnabled}
                    onToggle={() => setRoadMagnetEnabled(!isRoadMagnetEnabled)}
                />
            </div>
            <div className={styles.group}>
                <ToolbarSectionHeader icon="editing" title="Editing" />
                <RoadOptionButton
                    isActive={isRoadRemovalToolActive}
                    ariaLabel="Remove road section"
                    icon="remove"
                    isWide
                    onClick={selectRoadRemovalTool}
                />
                <RoadOptionButton
                    isActive={trafficSignEditMode === 'stop'}
                    ariaLabel="Place STOP sign"
                    icon="stop-sign"
                    onClick={() =>
                        selectTrafficSignMode(
                            trafficSignEditMode === 'stop' ? null : 'stop',
                        )
                    }
                />
                <RoadOptionButton
                    isActive={trafficSignEditMode === 'yield'}
                    ariaLabel="Place YIELD sign"
                    icon="yield-sign"
                    onClick={() =>
                        selectTrafficSignMode(
                            trafficSignEditMode === 'yield' ? null : 'yield',
                        )
                    }
                />
                <RoadOptionButton
                    isActive={trafficSignEditMode === 'remove'}
                    ariaLabel="Remove traffic sign"
                    icon="remove"
                    onClick={() =>
                        selectTrafficSignMode(
                            trafficSignEditMode === 'remove' ? null : 'remove',
                        )
                    }
                />
            </div>
            <div className={styles.group}>
                <ToolbarSectionHeader icon="markings" title="Markings" />
                <RoadOptionButton
                    isActive={crosswalkEditMode === 'place-crosswalk'}
                    ariaLabel="Place crosswalk"
                    icon="crosswalk"
                    onClick={() =>
                        selectCrosswalkEditMode(
                            crosswalkEditMode === 'place-crosswalk'
                                ? null
                                : 'place-crosswalk',
                        )
                    }
                />
                <RoadOptionButton
                    isActive={crosswalkEditMode === 'move-crosswalk'}
                    ariaLabel="Move crosswalk"
                    icon="crosswalk"
                    onClick={() =>
                        selectCrosswalkEditMode(
                            crosswalkEditMode === 'move-crosswalk'
                                ? null
                                : 'move-crosswalk',
                        )
                    }
                />
                <RoadOptionButton
                    isActive={crosswalkEditMode === 'remove-crosswalk'}
                    ariaLabel="Remove crosswalk"
                    icon="remove"
                    onClick={() =>
                        selectCrosswalkEditMode(
                            crosswalkEditMode === 'remove-crosswalk'
                                ? null
                                : 'remove-crosswalk',
                        )
                    }
                />
                <RoadOptionButton
                    isActive={crosswalkEditMode === 'restore-crosswalk'}
                    ariaLabel="Restore automatic crosswalk"
                    icon="restore"
                    onClick={() =>
                        selectCrosswalkEditMode(
                            crosswalkEditMode === 'restore-crosswalk'
                                ? null
                                : 'restore-crosswalk',
                        )
                    }
                />
            </div>
            <div className={styles.group}>
                <ToolbarSectionHeader icon="history" title="History" />
                <div className={styles.historyOptions}>
                    <RoadOptionButton
                        ariaLabel="Undo last road action"
                        isDisabled={!canUndo}
                        icon="arrow-left"
                        isToggle={false}
                        onClick={undo}
                    />
                    <RoadOptionButton
                        ariaLabel="Redo last road action"
                        isDisabled={!canRedo}
                        icon="arrow-right"
                        isToggle={false}
                        onClick={redo}
                    />
                </div>
            </div>
        </section>
    );
}

function isRoadToolSelected(
    selectedProfile: RoadProfile,
    selectedShape: RoadShape,
    profile: RoadProfile,
    shape: RoadShape,
): boolean {
    return (
        isSameRoadProfileFamily(selectedProfile, profile) &&
        selectedShape === shape
    );
}

function isSameRoadProfileFamily(
    selectedProfile: RoadProfile,
    profile: RoadProfile,
): boolean {
    if (selectedProfile === 'one-way-one-lane') {
        return profile === 'one-way-one-lane';
    }

    return getRoadProfileWithDirection(selectedProfile, false) === profile;
}

function useRoadKeyboardControls(
    isToolActive: boolean,
    isRoadToolActive: boolean,
    isRoadRemovalToolActive: boolean,
    hasDraft: boolean,
    selectedRoadShape: RoadShape,
    activateRoadTool: () => void,
    deactivateRoadTool: () => void,
    finishRoad: () => void,
    cancelRoad: () => void,
    undo: () => void,
    redo: () => void,
    selectTrafficSignMode: (mode: TrafficSignEditMode | null) => void,
    selectCrosswalkEditMode: (mode: CrosswalkEditMode | null) => void,
): void {
    useEffect(() => {
        const onKeyDown: (event: KeyboardEvent) => void = (
            event: KeyboardEvent,
        ): void => {
            if (event.ctrlKey && event.key.toLowerCase() === 'z') {
                event.preventDefault();
                undo();
                return;
            }

            if (event.ctrlKey && event.key.toLowerCase() === 'y') {
                event.preventDefault();
                redo();
                return;
            }

            if (event.key.toLowerCase() === 'r') {
                activateRoadTool();
                return;
            }

            if (!isToolActive) {
                return;
            }

            if (event.key === 'Enter' && selectedRoadShape !== 'straight') {
                finishRoad();
            }

            if (event.key === 'Escape') {
                if (!isRoadToolActive && !isRoadRemovalToolActive) {
                    selectTrafficSignMode(null);
                    selectCrosswalkEditMode(null);
                    return;
                }

                if (hasDraft) {
                    cancelRoad();
                } else {
                    deactivateRoadTool();
                }
            }
        };

        window.addEventListener('keydown', onKeyDown);

        return () => window.removeEventListener('keydown', onKeyDown);
    }, [
        activateRoadTool,
        cancelRoad,
        deactivateRoadTool,
        finishRoad,
        hasDraft,
        isRoadRemovalToolActive,
        isRoadToolActive,
        isToolActive,
        redo,
        selectedRoadShape,
        selectCrosswalkEditMode,
        selectTrafficSignMode,
        undo,
    ]);
}
