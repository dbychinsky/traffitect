import type { ReactElement } from 'react';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import { HudPanel } from '#/components/Hud/HudPanel';
import { isOneWayRoadProfile, type RoadProfile } from '#/roads/model';
import {
    useRoadEditorStore,
    type CrosswalkEditMode,
    type RoadShape,
    type TrafficSignEditMode,
} from '#/state/roadEditorStore';
import type { HudToolCategory, HudToolId } from '#/state/hudStore';
import { SnappingControl } from '#/components/RoadToolbar/SnappingControl';
import styles from './EditorHud.module.css';

interface ToolSettingsProps {
    readonly category: HudToolCategory | null;
    readonly selectedTool: HudToolId | undefined;
}

/**
 * Exposes immediate parameters for the active tool category.
 */
export function ToolSettings({
    category,
    selectedTool,
}: ToolSettingsProps): ReactElement | null {
    if (category === 'roads') {
        return <RoadSettings />;
    }
    if (category === 'markings' && selectedTool === 'crosswalk') {
        return <CrosswalkSettings />;
    }
    if (
        category === 'signs' &&
        (selectedTool === 'sign-stop' || selectedTool === 'sign-yield')
    ) {
        return <SignSettings />;
    }
    return null;
}

function RoadSettings(): ReactElement {
    const selectedRoadShape: RoadShape = useRoadEditorStore(
        (state) => state.selectedRoadShape,
    );
    const selectedRoadProfile: RoadProfile = useRoadEditorStore(
        (state) => state.selectedRoadProfile,
    );
    const selectRoadShape: (shape: RoadShape) => void = useRoadEditorStore(
        (state) => state.selectRoadShape,
    );
    const toggleOneWayRoad: () => void = useRoadEditorStore(
        (state) => state.toggleOneWayRoad,
    );
    const isRoadMagnetEnabled: boolean = useRoadEditorStore(
        (state) => state.isRoadMagnetEnabled,
    );
    const setRoadMagnetEnabled: (isEnabled: boolean) => void =
        useRoadEditorStore((state) => state.setRoadMagnetEnabled);

    return (
        <HudPanel className={styles.settings} title="Road settings">
            <div className={styles.settingGroup}>
                <span>Construction</span>
                <div className={styles.iconRow}>
                    <HudIconButton
                        ariaLabel="Straight construction"
                        icon="straight"
                        isActive={selectedRoadShape === 'straight'}
                        onClick={() => selectRoadShape('straight')}
                    />
                    <HudIconButton
                        ariaLabel="Curved construction"
                        icon="curved"
                        isActive={selectedRoadShape === 'curved'}
                        onClick={() => selectRoadShape('curved')}
                    />
                </div>
            </div>
            <div className={styles.settingGroup}>
                <span>Direction</span>
                <div className={styles.iconRow}>
                    <HudIconButton
                        ariaLabel="Two-way road"
                        icon="two-way"
                        isActive={!isOneWayRoadProfile(selectedRoadProfile)}
                        onClick={() => {
                            if (isOneWayRoadProfile(selectedRoadProfile)) {
                                toggleOneWayRoad();
                            }
                        }}
                    />
                    <HudIconButton
                        ariaLabel="One-way road"
                        icon="arrow-right"
                        isActive={isOneWayRoadProfile(selectedRoadProfile)}
                        isDisabled={selectedRoadProfile === 'one-way-one-lane'}
                        onClick={toggleOneWayRoad}
                    />
                </div>
            </div>
            <SnappingControl
                enabled={isRoadMagnetEnabled}
                onToggle={() => setRoadMagnetEnabled(!isRoadMagnetEnabled)}
            />
        </HudPanel>
    );
}

function CrosswalkSettings(): ReactElement {
    const editMode: CrosswalkEditMode | null = useRoadEditorStore(
        (state) => state.crosswalkEditMode,
    );
    const selectEditMode: (mode: CrosswalkEditMode | null) => void =
        useRoadEditorStore((state) => state.selectCrosswalkEditMode);
    const selectedSegmentCrosswalkId: string | null = useRoadEditorStore(
        (state) => state.selectedSegmentCrosswalkId,
    );

    return (
        <HudPanel className={styles.settings} title="Crosswalk">
            <div className={styles.segmented}>
                <ActionButton
                    label="Place crosswalk"
                    isActive={editMode === 'place-crosswalk'}
                    onClick={() => selectEditMode('place-crosswalk')}
                >
                    Place
                </ActionButton>
                <ActionButton
                    label="Move crosswalk"
                    isActive={editMode === 'move-crosswalk'}
                    onClick={() => selectEditMode('move-crosswalk')}
                >
                    Move
                </ActionButton>
                <ActionButton
                    label="Remove crosswalk"
                    isActive={editMode === 'remove-crosswalk'}
                    onClick={() => selectEditMode('remove-crosswalk')}
                >
                    Remove
                </ActionButton>
                <ActionButton
                    label="Restore automatic crosswalk"
                    isActive={editMode === 'restore-crosswalk'}
                    onClick={() => selectEditMode('restore-crosswalk')}
                >
                    Auto
                </ActionButton>
            </div>
            {editMode === 'move-crosswalk' ? (
                <p className={styles.crosswalkInstruction}>
                    {selectedSegmentCrosswalkId === null
                        ? 'Select a crossing to move.'
                        : 'Choose its new position.'}
                </p>
            ) : null}
        </HudPanel>
    );
}

function SignSettings(): ReactElement {
    const editMode: TrafficSignEditMode | null = useRoadEditorStore(
        (state) => state.trafficSignEditMode,
    );
    const selectEditMode: (mode: TrafficSignEditMode | null) => void =
        useRoadEditorStore((state) => state.selectTrafficSignMode);

    return (
        <HudPanel className={styles.settings} title="Traffic signs">
            <div className={styles.segmented}>
                <ActionButton
                    label="Place STOP sign"
                    isActive={editMode === 'stop'}
                    onClick={() => selectEditMode('stop')}
                >
                    STOP
                </ActionButton>
                <ActionButton
                    label="Place YIELD sign"
                    isActive={editMode === 'yield'}
                    onClick={() => selectEditMode('yield')}
                >
                    YIELD
                </ActionButton>
                <ActionButton
                    label="Remove traffic sign"
                    isActive={editMode === 'remove'}
                    onClick={() => selectEditMode('remove')}
                >
                    Remove
                </ActionButton>
            </div>
        </HudPanel>
    );
}

interface ActionButtonProps {
    readonly children: string;
    readonly isActive: boolean;
    readonly label: string;
    readonly onClick: () => void;
}

function ActionButton({
    children,
    isActive,
    label,
    onClick,
}: ActionButtonProps): ReactElement {
    return (
        <button
            aria-label={label}
            aria-pressed={isActive}
            className={styles.segment}
            type="button"
            onClick={onClick}
        >
            {children}
        </button>
    );
}
