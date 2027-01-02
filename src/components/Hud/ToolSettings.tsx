import type { TurnLaneEdit } from '#/roads/turnLanes';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import { HudPanel } from '#/components/Hud/HudPanel';
import {
    getRoadProfileLaneCount,
    isAsymmetricRoadProfile,
    isHighwayProfile,
    isOneWayRoadProfile,
    type RoadProfile,
} from '#/roads/model';
import {
    useRoadEditorStore,
    type CrosswalkEditMode,
    type RoadShape,
    type TrafficSignEditMode,
} from '#/state/roadEditorStore';
import type { HudToolCategory, HudToolId } from '#/state/hudStore';
import {
    getAsymmetricRoadIconKind,
    getPavementWordTemplateId,
    isHudPavementWordTool,
    isHudTrafficControlMarkingTool,
} from '#/components/Hud/editorToolRegistry';
import type { RoadIconKind } from '#/components/RoadToolbar/RoadIcon';
import {
    resolveRegionPreset,
    type MapSettings,
} from '#/config/regions/regionConfig';
import type { LongitudinalMarkingSelection } from '#/roads/markings/longitudinalMarkingPlacement';
import {
    getRoadMarkingStandard,
    type LongitudinalMarkingRole,
} from '#/roads/markings/roadMarkingStandards';
import {
    getLongitudinalMarkingEditError,
    type LongitudinalMarkingChoice,
    type LongitudinalMarkingEditError,
    type LongitudinalMarkingToolSettings,
} from '#/state/longitudinalMarkingEditing';
import type { TrafficControlMarkingType } from '#/roads/markings/roadMarkingConfiguration';
import type { TrafficControlMarkingSelection } from '#/roads/markings/trafficControlMarkingPlacement';
import type { TrafficControlMarkingPlacementError } from '#/roads/markings/trafficControlMarkings';
import {
    hasTrafficControlMarkingOfType,
    type TrafficControlMarkingEditAction,
    type TrafficControlMarkingEditMode,
} from '#/state/trafficControlMarkingEditing';
import { SnappingControl } from '#/components/RoadToolbar/SnappingControl';
import styles from './EditorHud.module.css';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import {
    getRoadSidewalkType,
    supportsSidewalk,
    type SidewalkType,
} from '#/roads/sidewalkTypes';
import {
    DEFAULT_SPEED_LIMITS,
    getRoadSpeedLimit,
    SPEED_LIMITS,
} from '#/roads/speedLimits';
import type { PavementWordEditorMode } from '#/state/roadEditorStore';
import { getLaneMovementConfiguration } from '#/roads/markings/roadMarkingConfiguration';
import {
    buildLaneGraph,
    type LaneGraph,
    type LaneMovementType,
} from '#/traffic/lanes/laneGraph';
import {
    createLaneMovementOwnerKey,
    type LaneMovementOwner,
} from '#/traffic/lanes/laneMovementConfiguration';
import {
    getLaneMovementEditorSelection,
    type LaneMovementEditorSelection,
} from '#/state/laneMovementEditing';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { useDepotToolStore } from '#/state/depotToolStore';
import { finishDepotWork, useWorkDepot } from '#/state/depotActions';
import type { RoadServiceDepot } from '#/roadService/depot';
import {
    findAvailableServiceCar,
    findWorkingVehicle,
} from '#/roadService/workZone';
import { assignApproachPriority } from '#/state/approachPriorityActions';
import {
    getApproachControls,
    getLaneUseControlSignOverrides,
} from '#/roads/markings/roadMarkingConfiguration';
import type { LaneUseControlSignPlacementIssue } from '#/roads/laneUseControlSigns';
import { resolveNetworkLaneUseControlSigns } from '#/scene/roads/laneUseControlSignResolution';
import { useHudStore } from '#/state/hudStore';
import { AutomaticTrafficSignalSettings } from '#/components/Hud/AutomaticTrafficSignalSettings';

interface ToolSettingsProps {
    readonly category: HudToolCategory | null;
    readonly layout?: 'desktop' | 'mobile';
    readonly selectedTool: HudToolId | undefined;
}

interface SettingsPanelProps {
    readonly children: ReactNode;
    readonly layout: 'desktop' | 'mobile';
    readonly title: string;
}

function SettingsPanel({
    children,
    layout,
    title,
}: SettingsPanelProps): ReactElement {
    const className: string | undefined =
        layout === 'mobile' ? styles.mobileContextualSettings : styles.settings;

    return layout === 'mobile' ? (
        <section
            aria-label={
                title.toLowerCase().endsWith('settings')
                    ? title
                    : `${title} settings`
            }
            className={className}
        >
            {children}
        </section>
    ) : (
        <HudPanel className={className} title={title}>
            {children}
        </HudPanel>
    );
}

/**
 * Exposes immediate parameters for the active tool category.
 */
export function ToolSettings({
    category,
    layout = 'desktop',
    selectedTool,
}: ToolSettingsProps): ReactElement | null {
    if (layout === 'mobile' && selectedTool === undefined) {
        return null;
    }
    if (category === 'roads') {
        return <RoadSettings layout={layout} />;
    }
    if (category === 'service' && selectedTool === 'place-depot') {
        return <DepotSettings layout={layout} />;
    }
    if (category === 'service' && selectedTool === 'work-zone') {
        return <WorkZoneSettings layout={layout} />;
    }
    if (category === 'junctions' && selectedTool === 'lane-connector') {
        return <LaneConnectorSettings layout={layout} />;
    }
    if (category === 'junctions' && selectedTool === 'approach-priority') {
        return <ApproachPrioritySettings layout={layout} />;
    }
    if (category === 'junctions' && selectedTool === 'traffic-lights') {
        return <SelectedJunctionTrafficSignalSettings layout={layout} />;
    }
    if (category === 'markings' && selectedTool === 'crosswalk') {
        return <CrosswalkSettings layout={layout} />;
    }
    if (category === 'markings' && selectedTool === 'lane-lines') {
        return <LongitudinalMarkingSettings layout={layout} />;
    }
    if (category === 'markings' && selectedTool === 'lane-arrows') {
        return <LaneUseArrowSettings layout={layout} />;
    }
    if (category === 'markings' && isHudPavementWordTool(selectedTool)) {
        return (
            <PavementWordSettings
                layout={layout}
                templateId={getPavementWordTemplateId(selectedTool)}
            />
        );
    }
    if (
        category === 'markings' &&
        isHudTrafficControlMarkingTool(selectedTool)
    ) {
        return (
            <TrafficControlMarkingSettings
                layout={layout}
                type={selectedTool}
            />
        );
    }
    if (
        category === 'signs' &&
        (selectedTool === 'sign-stop' || selectedTool === 'sign-yield')
    ) {
        return <SignSettings layout={layout} />;
    }
    if (category === 'signs' && selectedTool === 'sign-speed-limit') {
        return <SpeedLimitSettings layout={layout} />;
    }
    return null;
}

function SelectedJunctionTrafficSignalSettings({
    layout,
}: {
    readonly layout: 'desktop' | 'mobile';
}): ReactElement {
    const selection = useHudStore((state) => state.selectedObject);
    return (
        <AutomaticTrafficSignalSettings
            layout={layout}
            nodeId={selection?.kind === 'junction' ? selection.id : null}
        />
    );
}

function ApproachPrioritySettings({
    layout,
}: {
    readonly layout: 'desktop' | 'mobile';
}): ReactElement {
    const nodeId = useApproachPriorityStore((state) => state.nodeId);
    const segmentId = useApproachPriorityStore((state) => state.segmentId);
    const network = useRoadEditorStore((state) => state.network);
    const regionId = useRoadEditorStore((state) => state.mapSettings.regionId);
    const control = getApproachControls(network).find(
        (candidate) =>
            candidate.nodeId === nodeId && candidate.segmentId === segmentId,
    )?.control;
    const isApproachSelected: boolean = nodeId !== null && segmentId !== null;
    const selectedApproach =
        nodeId === null || segmentId === null ? null : { nodeId, segmentId };
    const setLaneUseControlSignsVisible = useRoadEditorStore(
        (state) => state.setLaneUseControlSignsVisible,
    );
    const laneUseSignsAreHidden: boolean = getLaneUseControlSignOverrides(
        network,
    ).some(
        (override) =>
            override.nodeId === nodeId && override.segmentId === segmentId,
    );
    const laneUseSignResolution = useMemo(() => {
        if (nodeId === null || segmentId === null || laneUseSignsAreHidden) {
            return null;
        }
        return resolveNetworkLaneUseControlSigns(
            network,
            buildLaneGraph(network),
            regionId,
        );
    }, [laneUseSignsAreHidden, network, nodeId, regionId, segmentId]);
    const laneUseSignDiagnostic: LaneUseControlSignPlacementIssue | null =
        laneUseSignResolution?.diagnostics.find(
            (diagnostic) =>
                diagnostic.nodeId === nodeId &&
                diagnostic.segmentId === segmentId,
        )?.reason ?? null;
    const laneUseSignIsGenerated: boolean =
        laneUseSignResolution?.signs.some(
            (sign) => sign.nodeId === nodeId && sign.segmentId === segmentId,
        ) ?? false;
    return (
        <SettingsPanel layout={layout} title="Approach Priority">
            <p aria-live="polite" className={styles.crosswalkInstruction}>
                {nodeId === null
                    ? 'Select a junction.'
                    : segmentId === null
                      ? 'Select an incoming approach.'
                      : `Approach selected. Current control: ${control?.toUpperCase() ?? 'AUTO'}.`}
            </p>
            {isApproachSelected ? (
                <>
                    <div className={styles.segmented}>
                        <ActionButton
                            isActive={control === undefined}
                            label="Set Auto control"
                            onClick={() => assignApproachPriority(null)}
                        >
                            Auto
                        </ActionButton>
                        <ActionButton
                            isActive={control === 'stop'}
                            label="Set STOP control"
                            onClick={() => assignApproachPriority('stop')}
                        >
                            STOP
                        </ActionButton>
                        <ActionButton
                            isActive={control === 'yield'}
                            label="Set YIELD control"
                            onClick={() => assignApproachPriority('yield')}
                        >
                            YIELD
                        </ActionButton>
                    </div>
                    {laneUseSignIsGenerated || laneUseSignsAreHidden ? (
                        <p className={styles.crosswalkInstruction}>
                            Lane-use signs:{' '}
                            {laneUseSignsAreHidden ? 'Hidden' : 'Automatic'}
                        </p>
                    ) : null}
                    {laneUseSignDiagnostic === null ? null : (
                        <p
                            aria-live="polite"
                            className={styles.crosswalkInstruction}
                        >
                            {getLaneUseSignDiagnosticMessage(
                                laneUseSignDiagnostic,
                            )}
                        </p>
                    )}
                    {laneUseSignIsGenerated || laneUseSignsAreHidden ? (
                        <div className={styles.segmented}>
                            <ActionButton
                                isActive={!laneUseSignsAreHidden}
                                label="Restore automatic lane-use signs"
                                isDisabled={
                                    selectedApproach === null ||
                                    !laneUseSignsAreHidden
                                }
                                onClick={() =>
                                    selectedApproach === null
                                        ? undefined
                                        : setLaneUseControlSignsVisible(
                                              selectedApproach,
                                              true,
                                          )
                                }
                            >
                                Restore Auto
                            </ActionButton>
                            <ActionButton
                                isActive={laneUseSignsAreHidden}
                                label="Hide automatic lane-use signs"
                                isDisabled={
                                    selectedApproach === null ||
                                    laneUseSignsAreHidden
                                }
                                onClick={() =>
                                    selectedApproach === null
                                        ? undefined
                                        : setLaneUseControlSignsVisible(
                                              selectedApproach,
                                              false,
                                          )
                                }
                            >
                                Hide signs
                            </ActionButton>
                        </div>
                    ) : null}
                </>
            ) : null}
            <div className={styles.segmented}>
                <ActionButton
                    isActive={false}
                    isDisabled={nodeId === null}
                    label="Back in approach priority"
                    onClick={() => {
                        if (segmentId !== null)
                            useApproachPriorityStore
                                .getState()
                                .selectApproach(null);
                        else
                            useApproachPriorityStore
                                .getState()
                                .selectNode(null);
                    }}
                >
                    Back
                </ActionButton>
            </div>
        </SettingsPanel>
    );
}

function getLaneUseSignDiagnosticMessage(
    reason: LaneUseControlSignPlacementIssue,
): string {
    switch (reason) {
        case 'approach-too-short':
            return 'Lane-use sign omitted: not enough approach length.';
        case 'roadside-conflict':
            return 'Lane-use sign omitted: roadside placement is blocked.';
        case 'sign-conflict':
            return 'Lane-use sign omitted: another sign is too close.';
    }
}

function LaneConnectorSettings({
    layout,
}: {
    readonly layout: 'desktop' | 'mobile';
}): ReactElement {
    const nodeId = useLaneConnectorStore((state) => state.nodeId);
    const owner = useRoadEditorStore(
        (state) => state.selectedLaneMovementOwner,
    );
    const network = useRoadEditorStore((state) => state.network);
    const restore = useRoadEditorStore(
        (state) => state.restoreAutomaticLaneMovement,
    );
    const graph = useMemo(() => buildLaneGraph(network), [network]);
    const hasUnavailable =
        owner !== null &&
        (graph.unavailableExplicitConnectionKeys ?? []).some((key) =>
            key.startsWith(`${createLaneMovementOwnerKey(owner)}->`),
        );
    return (
        <SettingsPanel layout={layout} title="Lane Connector">
            <p aria-live="polite" className={styles.crosswalkInstruction}>
                {nodeId === null
                    ? 'Select a junction.'
                    : owner === null
                      ? 'Select an incoming lane.'
                      : 'Select an outgoing lane to toggle its connection.'}
            </p>
            {hasUnavailable ? (
                <p role="alert">Some saved connections are unavailable.</p>
            ) : null}
            <div className={styles.segmented}>
                <ActionButton
                    isActive={false}
                    isDisabled={owner === null}
                    label="Restore automatic lane connections"
                    onClick={restore}
                >
                    Auto
                </ActionButton>
                <ActionButton
                    isActive={false}
                    isDisabled={nodeId === null}
                    label="Back in lane connector"
                    onClick={() => {
                        if (owner !== null) {
                            useRoadEditorStore.setState({
                                selectedLaneMovementOwner: null,
                            });
                        } else {
                            useLaneConnectorStore.getState().selectNode(null);
                        }
                    }}
                >
                    Back
                </ActionButton>
            </div>
        </SettingsPanel>
    );
}

function PavementWordSettings({
    layout,
    templateId,
}: {
    readonly layout: 'desktop' | 'mobile';
    readonly templateId: PavementWordEditorMode['templateId'];
}): ReactElement {
    const mode: PavementWordEditorMode | null = useRoadEditorStore(
        (state) => state.pavementWordEditMode,
    );
    const selectMode = useRoadEditorStore(
        (state) => state.selectPavementWordEditMode,
    );
    const currentAction =
        mode?.templateId === templateId ? mode.action : 'place';

    return (
        <SettingsPanel layout={layout} title={`${templateId} pavement word`}>
            <p aria-live="polite" className={styles.crosswalkInstruction}>
                Place, move, or remove the semantic pavement word on a lane.
            </p>
            <div className={styles.segmented}>
                {(['place', 'move', 'remove'] as const).map((action) => (
                    <ActionButton
                        key={action}
                        isActive={currentAction === action}
                        isDisabled={false}
                        label={`${action} ${templateId} pavement word`}
                        onClick={() => selectMode({ action, templateId })}
                    >
                        {action[0].toUpperCase() + action.slice(1)}
                    </ActionButton>
                ))}
            </div>
        </SettingsPanel>
    );
}

const LANE_MOVEMENT_OPTIONS: readonly {
    readonly label: string;
    readonly movement: LaneMovementType;
}[] = Object.freeze([
    { label: 'Left', movement: 'left' },
    { label: 'Straight', movement: 'straight' },
    { label: 'Right', movement: 'right' },
]);

function LaneUseArrowSettings({
    layout,
}: {
    readonly layout: 'desktop' | 'mobile';
}): ReactElement {
    const network: RoadNetwork = useRoadEditorStore((state) => state.network);
    const owner: LaneMovementOwner | null = useRoadEditorStore(
        (state) => state.selectedLaneMovementOwner,
    );
    const toggleMovement: (movement: LaneMovementType) => void =
        useRoadEditorStore((state) => state.toggleLaneMovement);
    const restoreAutomatic: () => void = useRoadEditorStore(
        (state) => state.restoreAutomaticLaneMovement,
    );
    const setArrowVisibility: (visibility: 'hidden' | 'visible') => void =
        useRoadEditorStore((state) => state.setLaneUseArrowVisibility);
    const graph: LaneGraph = useMemo(() => buildLaneGraph(network), [network]);
    const configuration =
        owner === null ? null : getLaneMovementConfiguration(network, owner);
    const selection: LaneMovementEditorSelection | null =
        owner === null ? null : getLaneMovementEditorSelection(graph, owner);
    const isArrowVisible: boolean =
        configuration?.arrowVisibility === 'visible';
    const instruction: string =
        selection === null
            ? 'Select an incoming lane near a junction.'
            : selection.availableMovements.length === 0
              ? 'This lane has no safe movement options.'
              : 'Choose permitted movements.';

    return (
        <SettingsPanel layout={layout} title="Lane-use arrows">
            <p aria-live="polite" className={styles.crosswalkInstruction}>
                {instruction}
            </p>
            <div className={styles.segmented}>
                {LANE_MOVEMENT_OPTIONS.map(({ label, movement }) => {
                    const isAvailable: boolean =
                        selection?.availableMovements.includes(movement) ??
                        false;
                    const isActive: boolean =
                        selection?.effectiveMovements.includes(movement) ??
                        false;
                    const isLastEffectiveMovement: boolean =
                        isActive && selection?.effectiveMovements.length === 1;

                    return (
                        <ActionButton
                            key={movement}
                            isActive={isActive}
                            isDisabled={!isAvailable || isLastEffectiveMovement}
                            label={`${isActive ? 'Disallow' : 'Allow'} ${label} movement`}
                            onClick={() => toggleMovement(movement)}
                        >
                            {label}
                        </ActionButton>
                    );
                })}
            </div>
            <div className={styles.segmented}>
                <ActionButton
                    isActive={configuration?.mode === 'automatic'}
                    isDisabled={
                        selection === null ||
                        configuration?.mode === 'automatic'
                    }
                    label="Restore automatic lane movements"
                    onClick={restoreAutomatic}
                >
                    Auto
                </ActionButton>
                <ActionButton
                    isActive={isArrowVisible}
                    isDisabled={selection === null}
                    label={
                        isArrowVisible
                            ? 'Hide lane-use arrow'
                            : 'Show lane-use arrow'
                    }
                    onClick={() =>
                        setArrowVisibility(
                            isArrowVisible ? 'hidden' : 'visible',
                        )
                    }
                >
                    {isArrowVisible ? 'Hide' : 'Show'}
                </ActionButton>
            </div>
        </SettingsPanel>
    );
}

/** Tools of the upgrade mode that change the turn lanes of an approach. */
const TURN_LANE_TOOLS: readonly {
    readonly edit: TurnLaneEdit;
    readonly icon: RoadIconKind;
    readonly label: string;
}[] = [
    { edit: 'left', icon: 'turn-lane-left', label: 'Add left-turn lane' },
    { edit: 'right', icon: 'turn-lane-right', label: 'Add right-turn lane' },
    { edit: 'remove', icon: 'restore', label: 'Remove turn lanes' },
];

const SIDEWALK_TOOLS: readonly {
    readonly icon: RoadIconKind;
    readonly label: string;
    readonly type: SidewalkType;
}[] = [
    { icon: 'sidewalk-none', label: 'No sidewalk', type: 'none' },
    { icon: 'sidewalk-urban', label: 'Urban sidewalk', type: 'urban' },
    {
        icon: 'sidewalk-residential',
        label: 'Residential sidewalk',
        type: 'residential',
    },
];

function RoadSettings({
    layout,
}: {
    readonly layout: 'desktop' | 'mobile';
}): ReactElement {
    const selectedRoadShape: RoadShape = useRoadEditorStore(
        (state) => state.selectedRoadShape,
    );
    const selectedRoadProfile: RoadProfile = useRoadEditorStore(
        (state) => state.selectedRoadProfile,
    );
    const selectRoadShape: (shape: RoadShape) => void = useRoadEditorStore(
        (state) => state.selectRoadShape,
    );
    const isRoadUpgradeMode: boolean = useRoadEditorStore(
        (state) => state.isRoadUpgradeMode,
    );
    const turnLaneEdit = useRoadEditorStore((state) => state.turnLaneEdit);
    const sidewalkEdit = useRoadEditorStore((state) => state.sidewalkEdit);
    const selectedSidewalkType = useRoadEditorStore(
        (state) => state.selectedSidewalkType,
    );
    const selectSidewalkType = useRoadEditorStore(
        (state) => state.selectSidewalkType,
    );
    // The sidewalk of an existing road does not depend on the selected type.
    const canSelectSidewalk: boolean =
        isRoadUpgradeMode || supportsSidewalk(selectedRoadProfile);
    const activeSidewalkType: SidewalkType | null = isRoadUpgradeMode
        ? sidewalkEdit
        : getRoadSidewalkType({
              profile: selectedRoadProfile,
              sidewalkType: selectedSidewalkType,
          });
    const selectRoadUpgradeMode = useRoadEditorStore(
        (state) => state.selectRoadUpgradeMode,
    );
    const toggleOneWayRoad: () => void = useRoadEditorStore(
        (state) => state.toggleOneWayRoad,
    );
    const reverseSelectedRoadAsymmetry: () => void = useRoadEditorStore(
        (state) => state.reverseSelectedRoadAsymmetry,
    );
    const isRoadMagnetEnabled: boolean = useRoadEditorStore(
        (state) => state.isRoadMagnetEnabled,
    );
    const setRoadMagnetEnabled: (isEnabled: boolean) => void =
        useRoadEditorStore((state) => state.setRoadMagnetEnabled);

    return (
        <SettingsPanel layout={layout} title="Road settings">
            <div className={styles.settingRow}>
                <div
                    aria-label="Road shape"
                    className={styles.settingGroup}
                    role="group"
                >
                    <div className={styles.iconRow}>
                        <HudIconButton
                            ariaLabel="Straight construction"
                            icon="straight"
                            isActive={
                                !isRoadUpgradeMode &&
                                selectedRoadShape === 'straight'
                            }
                            onClick={() => selectRoadShape('straight')}
                        />
                        <HudIconButton
                            ariaLabel="Curved construction"
                            icon="curved"
                            isActive={
                                !isRoadUpgradeMode &&
                                selectedRoadShape === 'curved'
                            }
                            onClick={() => selectRoadShape('curved')}
                        />
                        <HudIconButton
                            ariaLabel="Upgrade existing road"
                            icon="road-type"
                            isActive={
                                isRoadUpgradeMode &&
                                turnLaneEdit === null &&
                                sidewalkEdit === null
                            }
                            onClick={() => selectRoadUpgradeMode()}
                        />
                    </div>
                </div>
                <div
                    aria-label="Road direction"
                    className={styles.settingGroup}
                    role="group"
                >
                    <div className={styles.iconRow}>
                        <HudIconButton
                            ariaLabel="Two-way road"
                            icon="two-way"
                            isActive={!isOneWayRoadProfile(selectedRoadProfile)}
                            isDisabled={isHighwayProfile(selectedRoadProfile)}
                            onClick={() => {
                                if (isOneWayRoadProfile(selectedRoadProfile)) {
                                    toggleOneWayRoad();
                                }
                            }}
                        />
                        <HudIconButton
                            ariaLabel="One-way road"
                            icon="one-way"
                            isActive={isOneWayRoadProfile(selectedRoadProfile)}
                            isDisabled={
                                selectedRoadProfile === 'one-way-one-lane' ||
                                isAsymmetricRoadProfile(selectedRoadProfile) ||
                                isHighwayProfile(selectedRoadProfile)
                            }
                            onClick={toggleOneWayRoad}
                        />
                    </div>
                </div>
                <SnappingControl
                    enabled={isRoadMagnetEnabled}
                    onToggle={() => setRoadMagnetEnabled(!isRoadMagnetEnabled)}
                />
            </div>
            <div
                aria-label="Sidewalk type"
                className={styles.settingGroup}
                role="group"
            >
                <div className={styles.iconRow}>
                    {SIDEWALK_TOOLS.map(({ icon, label, type }) => (
                        <HudIconButton
                            key={type}
                            ariaLabel={label}
                            icon={icon}
                            isActive={activeSidewalkType === type}
                            isDisabled={!canSelectSidewalk}
                            onClick={() => selectSidewalkType(type)}
                        />
                    ))}
                </div>
            </div>
            {isRoadUpgradeMode ? (
                <div
                    aria-label="Turn lanes"
                    className={styles.settingGroup}
                    role="group"
                >
                    <div className={styles.iconRow}>
                        {TURN_LANE_TOOLS.map(({ edit, icon, label }) => (
                            <HudIconButton
                                key={edit}
                                ariaLabel={label}
                                icon={icon}
                                isActive={turnLaneEdit === edit}
                                onClick={() => selectRoadUpgradeMode(edit)}
                            />
                        ))}
                    </div>
                </div>
            ) : null}
            {isAsymmetricRoadProfile(selectedRoadProfile) ? (
                <div
                    aria-label="Road asymmetry"
                    className={styles.settingGroup}
                    role="group"
                >
                    <span
                        aria-live="polite"
                        className={styles.asymmetryLaneCounts}
                    >
                        {`Forward ${getRoadProfileLaneCount(selectedRoadProfile, 'forward')} · Backward ${getRoadProfileLaneCount(selectedRoadProfile, 'backward')}`}
                    </span>
                    <HudIconButton
                        ariaLabel="Reverse asymmetry"
                        icon={getAsymmetricRoadIconKind(selectedRoadProfile)}
                        onClick={reverseSelectedRoadAsymmetry}
                    />
                </div>
            ) : null}
        </SettingsPanel>
    );
}

function CrosswalkSettings({
    layout,
}: {
    readonly layout: 'desktop' | 'mobile';
}): ReactElement {
    const editMode: CrosswalkEditMode | null = useRoadEditorStore(
        (state) => state.crosswalkEditMode,
    );
    const selectEditMode: (mode: CrosswalkEditMode | null) => void =
        useRoadEditorStore((state) => state.selectCrosswalkEditMode);
    const selectedSegmentCrosswalkId: string | null = useRoadEditorStore(
        (state) => state.selectedSegmentCrosswalkId,
    );

    return (
        <SettingsPanel layout={layout} title="Crosswalk">
            {editMode === 'move-crosswalk' ? (
                <p className={styles.crosswalkInstruction}>
                    {selectedSegmentCrosswalkId === null
                        ? 'Select a crossing to move.'
                        : 'Choose its new position.'}
                </p>
            ) : null}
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
        </SettingsPanel>
    );
}

const LONGITUDINAL_MARKING_CHOICES: readonly {
    readonly choice: LongitudinalMarkingChoice;
    readonly icon: RoadIconKind;
    readonly label: string;
}[] = Object.freeze([
    { choice: 'automatic', icon: 'restore', label: 'Automatic lines' },
    { choice: 'dashed', icon: 'line-dashed', label: 'Dashed line' },
    { choice: 'solid', icon: 'line-solid', label: 'Solid line' },
    { choice: 'double-solid', icon: 'line-double', label: 'Double solid line' },
    {
        choice: 'solid-dashed',
        icon: 'line-solid-dashed',
        label: 'Solid and dashed line',
    },
    { choice: 'disabled', icon: 'line-none', label: 'No line' },
]);

function LongitudinalMarkingSettings({
    layout,
}: {
    readonly layout: 'desktop' | 'mobile';
}): ReactElement {
    const settings: LongitudinalMarkingToolSettings = useRoadEditorStore(
        (state) => state.longitudinalMarkingSettings,
    );
    const selection: LongitudinalMarkingSelection | null = useRoadEditorStore(
        (state) => state.hoveredLongitudinalMarking,
    );
    const anchor: LongitudinalMarkingSelection | null = useRoadEditorStore(
        (state) => state.longitudinalMarkingAnchor,
    );
    const mapSettings: MapSettings = useRoadEditorStore(
        (state) => state.mapSettings,
    );
    const updateSettings: (
        settings: Partial<LongitudinalMarkingToolSettings>,
    ) => void = useRoadEditorStore(
        (state) => state.updateLongitudinalMarkingSettings,
    );
    const error: LongitudinalMarkingEditError | null =
        selection === null
            ? null
            : getLongitudinalMarkingEditError(
                  getRoadMarkingStandard(
                      resolveRegionPreset(mapSettings.regionId)
                          .roadMarkingStandardId,
                  ),
                  settings,
                  selection,
                  anchor,
              );
    const message: string | null =
        error === 'pattern-not-permitted' && selection !== null
            ? `Not permitted for a ${getLongitudinalRoleLabel(selection.role)}.`
            : error === 'interval-too-short'
              ? 'The section is too short.'
              : anchor !== null
                ? 'Choose the section end.'
                : null;
    const solidSideLabel: string =
        settings.solidSide === 'left'
            ? 'Solid stripe on the left'
            : 'Solid stripe on the right';

    return (
        <SettingsPanel layout={layout} title="Lane lines">
            {message === null ? null : (
                <p aria-live="polite" className={styles.crosswalkInstruction}>
                    {message}
                </p>
            )}
            <div className={styles.iconRow}>
                {LONGITUDINAL_MARKING_CHOICES.map(({ choice, icon, label }) => (
                    <HudIconButton
                        key={choice}
                        ariaLabel={label}
                        icon={icon}
                        isActive={settings.choice === choice}
                        onClick={() => updateSettings({ choice })}
                    />
                ))}
            </div>
            <div className={styles.iconRow}>
                <div className={styles.segmented}>
                    <ActionButton
                        label="Edit the whole segment line"
                        isActive={settings.scope === 'segment'}
                        onClick={() => updateSettings({ scope: 'segment' })}
                    >
                        Segment
                    </ActionButton>
                    <ActionButton
                        label="Edit a section of the line"
                        isActive={settings.scope === 'section'}
                        onClick={() => updateSettings({ scope: 'section' })}
                    >
                        Section
                    </ActionButton>
                </div>
                {settings.choice === 'solid-dashed' ? (
                    <HudIconButton
                        ariaLabel={solidSideLabel}
                        icon={
                            settings.solidSide === 'left'
                                ? 'arrow-left'
                                : 'arrow-right'
                        }
                        onClick={() =>
                            updateSettings({
                                solidSide:
                                    settings.solidSide === 'left'
                                        ? 'right'
                                        : 'left',
                            })
                        }
                    />
                ) : null}
            </div>
        </SettingsPanel>
    );
}

function getLongitudinalRoleLabel(role: LongitudinalMarkingRole): string {
    switch (role) {
        case 'lane-divider':
            return 'lane divider';
        case 'opposing-direction-divider':
            return 'centre line';
        case 'road-edge':
            return 'road edge';
    }
}

const TRAFFIC_CONTROL_MARKING_ACTIONS: readonly {
    readonly action: TrafficControlMarkingEditAction;
    readonly caption: string;
    readonly verb: string;
}[] = Object.freeze([
    { action: 'place', caption: 'Place', verb: 'Place' },
    { action: 'move', caption: 'Move', verb: 'Move' },
    { action: 'remove', caption: 'Remove', verb: 'Remove' },
    { action: 'restore', caption: 'Auto', verb: 'Restore automatic' },
]);

interface TrafficControlMarkingSettingsProps {
    readonly layout: 'desktop' | 'mobile';
    readonly type: TrafficControlMarkingType;
}

function TrafficControlMarkingSettings({
    layout,
    type,
}: TrafficControlMarkingSettingsProps): ReactElement {
    const mode: TrafficControlMarkingEditMode | null = useRoadEditorStore(
        (state) => state.trafficControlMarkingEditMode,
    );
    const selection: TrafficControlMarkingSelection | null = useRoadEditorStore(
        (state) => state.hoveredTrafficControlMarking,
    );
    const hasPickedUpMarking: boolean = useRoadEditorStore(
        (state) => state.selectedTrafficControlMarkingApproach !== null,
    );
    const selectMode: (mode: TrafficControlMarkingEditMode | null) => void =
        useRoadEditorStore(
            (state) => state.selectTrafficControlMarkingEditMode,
        );
    const label: string = getTrafficControlMarkingLabel(type);
    const activeAction: TrafficControlMarkingEditAction | null =
        mode?.type === type ? mode.action : null;
    const message: string | null =
        activeAction === null
            ? null
            : getTrafficControlMarkingMessage(
                  type,
                  activeAction,
                  selection,
                  hasPickedUpMarking,
              );

    return (
        <SettingsPanel layout={layout} title={label}>
            {/* The message sits above the actions, so the bottom-anchored
                buttons keep their position while it appears. */}
            {message === null ? null : (
                <p aria-live="polite" className={styles.crosswalkInstruction}>
                    {message}
                </p>
            )}
            <div className={styles.segmented}>
                {TRAFFIC_CONTROL_MARKING_ACTIONS.map(
                    ({ action, caption, verb }) => (
                        <ActionButton
                            key={action}
                            label={`${verb} ${label}`}
                            isActive={activeAction === action}
                            onClick={() => selectMode({ action, type })}
                        >
                            {caption}
                        </ActionButton>
                    ),
                )}
            </div>
        </SettingsPanel>
    );
}

function getTrafficControlMarkingLabel(
    type: TrafficControlMarkingType,
): string {
    return type === 'stop-line' ? 'STOP line' : 'YIELD line';
}

/**
 * Explains the next step or why the pointer position cannot be used.
 */
function getTrafficControlMarkingMessage(
    type: TrafficControlMarkingType,
    action: TrafficControlMarkingEditAction,
    selection: TrafficControlMarkingSelection | null,
    hasPickedUpMarking: boolean,
): string | null {
    const label: string = getTrafficControlMarkingLabel(type);

    if (action === 'move' && !hasPickedUpMarking) {
        return selection !== null &&
            selection.effectiveMarking !== null &&
            selection.effectiveMarking.type !== type
            ? `This approach has a ${getTrafficControlMarkingLabel(selection.effectiveMarking.type)}.`
            : `Select a ${label} to move.`;
    }
    if (selection === null) {
        return action === 'move'
            ? 'Choose its new position on the same road.'
            : null;
    }
    if (action === 'place' || action === 'move') {
        return selection.placement.success
            ? action === 'move'
                ? 'Choose its new position on the same road.'
                : null
            : getPlacementErrorMessage(selection.placement.error, selection);
    }
    if (action === 'remove') {
        return hasTrafficControlMarkingOfType(selection, type)
            ? null
            : `No ${label} here.`;
    }

    return selection.override === null ? 'Already automatic.' : null;
}

function getPlacementErrorMessage(
    error: TrafficControlMarkingPlacementError,
    selection: TrafficControlMarkingSelection,
): string {
    switch (error) {
        case 'crosswalk-conflict':
            return 'Too close to a crosswalk.';
        case 'insufficient-space':
            return 'The road is too short here.';
        case 'junction-conflict':
            return 'Too close to the junction.';
        case 'marking-conflict':
            return 'Another marking controls this approach.';
        case 'outgoing-approach':
            return 'Traffic leaves the junction here.';
        case 'outside-pavement':
            return 'The marking does not fit the road.';
        case 'sign-conflict':
            return selection.signType === 'stop'
                ? 'A STOP sign controls this approach.'
                : 'A YIELD sign controls this approach.';
        case 'too-far-from-junction':
            return 'Too far from the junction.';
    }
}

function DepotSettings({
    layout,
}: {
    readonly layout: 'desktop' | 'mobile';
}): ReactElement {
    const rotationSteps: number = useDepotToolStore(
        (state) => state.rotationSteps,
    );
    const resetRotation = useDepotToolStore((state) => state.resetRotation);
    const rotate = useDepotToolStore((state) => state.rotate);

    return (
        <SettingsPanel layout={layout} title="Depot rotation">
            <div className={styles.segmented}>
                <ActionButton
                    isActive={false}
                    label="Rotate depot left"
                    onClick={() => rotate(1)}
                >
                    ↺ 15°
                </ActionButton>
                <ActionButton
                    isActive={false}
                    label="Rotate depot right"
                    onClick={() => rotate(-1)}
                >
                    ↻ 15°
                </ActionButton>
                <ActionButton
                    isActive={false}
                    isDisabled={rotationSteps === 0}
                    label="Face the road"
                    onClick={resetRotation}
                >
                    Face road
                </ActionButton>
            </div>
            {layout === 'desktop' ? (
                <p className={styles.crosswalkInstruction}>
                    Press R or Shift+R to rotate.
                </p>
            ) : null}
        </SettingsPanel>
    );
}

function WorkZoneSettings({
    layout,
}: {
    readonly layout: 'desktop' | 'mobile';
}): ReactElement {
    const depot = useWorkDepot();
    const depots = useRoadEditorStore((state) => state.depots);
    const selectDepot = useDepotToolStore((state) => state.selectDepot);
    const isWorking: boolean =
        depot !== null && findWorkingVehicle(depot) !== null;
    const isAvailable: boolean =
        depot !== null && findAvailableServiceCar(depot) !== null;
    const instruction: string =
        depot === null
            ? 'Place a depot first.'
            : isWorking
              ? 'The service car is busy in a work zone.'
              : isAvailable
                ? 'Select a place beside a road.'
                : 'This depot has no service car.';

    function selectNeighbour(step: number): void {
        const index: number = depots.findIndex(({ id }) => id === depot?.id);
        selectDepot(depots[(index + step + depots.length) % depots.length].id);
    }

    return (
        <SettingsPanel layout={layout} title="Work zone">
            {depot === null ? null : (
                <div className={styles.segmented}>
                    {depots.length > 1 ? (
                        <ActionButton
                            isActive={false}
                            label="Previous depot"
                            onClick={() => selectNeighbour(-1)}
                        >
                            ‹
                        </ActionButton>
                    ) : null}
                    <span className={styles.segmentLabel}>
                        {getDepotLabel(depot)}
                    </span>
                    {depots.length > 1 ? (
                        <ActionButton
                            isActive={false}
                            label="Next depot"
                            onClick={() => selectNeighbour(1)}
                        >
                            ›
                        </ActionButton>
                    ) : null}
                    <ActionButton
                        isActive={false}
                        isDisabled={!isWorking}
                        label="Finish work"
                        onClick={() => finishDepotWork(depot.id)}
                    >
                        Finish work
                    </ActionButton>
                </div>
            )}
            <p className={styles.crosswalkInstruction} role="status">
                {instruction}
            </p>
        </SettingsPanel>
    );
}

/** Turns `depot-2` into "Depot 2" and keeps other identifiers. */
function getDepotLabel({ id }: RoadServiceDepot): string {
    return id.replace(/^depot-(\d+)$/, 'Depot $1');
}

function SignSettings({
    layout,
}: {
    readonly layout: 'desktop' | 'mobile';
}): ReactElement {
    const editMode: TrafficSignEditMode | null = useRoadEditorStore(
        (state) => state.trafficSignEditMode,
    );
    const selectEditMode: (mode: TrafficSignEditMode | null) => void =
        useRoadEditorStore((state) => state.selectTrafficSignMode);

    return (
        <SettingsPanel layout={layout} title="Traffic signs">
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
        </SettingsPanel>
    );
}

function SpeedLimitSettings({
    layout,
}: {
    readonly layout: 'desktop' | 'mobile';
}): ReactElement {
    const speedLimit: number | null = useRoadEditorStore(
        (state) => state.selectedSpeedLimit,
    );
    const selectSpeedLimit = useRoadEditorStore(
        (state) => state.selectSpeedLimitTool,
    );
    const hoveredRoad: RoadSegment | undefined = useRoadEditorStore((state) =>
        state.network.segments.find(
            ({ id }) => id === state.hoveredRoadSegment?.segmentId,
        ),
    );
    // Without a limit, the buttons start at a residential street.
    const index: number = SPEED_LIMITS.indexOf(
        speedLimit ?? DEFAULT_SPEED_LIMITS['two-lane'],
    );

    return (
        <SettingsPanel layout={layout} title="Speed limit">
            <div className={styles.segmented}>
                <ActionButton
                    isActive={false}
                    isDisabled={index === 0}
                    label="Lower speed limit"
                    onClick={() => selectSpeedLimit(SPEED_LIMITS[index - 1])}
                >
                    −
                </ActionButton>
                <output
                    aria-label="Selected speed limit"
                    className={styles.segmentLabel}
                >
                    {speedLimit === null ? 'Road type' : `${speedLimit} mph`}
                </output>
                <ActionButton
                    isActive={false}
                    isDisabled={index === SPEED_LIMITS.length - 1}
                    label="Raise speed limit"
                    onClick={() => selectSpeedLimit(SPEED_LIMITS[index + 1])}
                >
                    +
                </ActionButton>
                <ActionButton
                    isActive={speedLimit === null}
                    label="Use the limit of the road type"
                    onClick={() => selectSpeedLimit(null)}
                >
                    Auto
                </ActionButton>
            </div>
            <p className={styles.crosswalkInstruction} role="status">
                {hoveredRoad === undefined
                    ? 'Select a road.'
                    : `This road: ${getRoadSpeedLimit(hoveredRoad)} mph.`}
            </p>
        </SettingsPanel>
    );
}

interface ActionButtonProps {
    readonly children: string;
    readonly isActive: boolean;
    readonly isDisabled?: boolean;
    readonly label: string;
    readonly onClick: () => void;
}

function ActionButton({
    children,
    isActive,
    isDisabled = false,
    label,
    onClick,
}: ActionButtonProps): ReactElement {
    return (
        <button
            aria-label={label}
            aria-pressed={isActive}
            className={styles.segment}
            disabled={isDisabled}
            type="button"
            onClick={onClick}
        >
            {children}
        </button>
    );
}
