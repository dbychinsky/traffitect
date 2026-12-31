import { useMemo, type ReactElement } from 'react';
import type { RoadPoint } from '#/roads/model';
import type { PavementWordEditorMode } from '#/state/roadEditorStore';
import type { TrafficControlMarkingEditMode } from '#/state/trafficControlMarkingEditing';
import type { TrafficSignEditMode } from '#/state/roadEditorStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useTouchPointerPresentationStore } from '#/state/touchPointerPresentationStore';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    findClosestLanePosition,
    type LanePositionSelection,
} from '#/traffic/lanes/laneInspection';
import type { LaneMovementOwner } from '#/traffic/lanes/laneMovementConfiguration';
import { findEditableLaneMovementOwner } from '#/state/laneMovementEditing';
import {
    useVehicleRoutingStore,
    type RouteSelectionMode,
} from '#/state/vehicleRoutingStore';
import styles from './MobileToolActions.module.css';
import type { PavementWordSelection } from '#/roads/markings/pavementWordPlacement';
import {
    applyDepotTool,
    useDepotPlacementPreview,
    useDepotRemovalTarget,
    useWorkZonePreview,
} from '#/state/depotActions';
import { useDepotToolStore } from '#/state/depotToolStore';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';

interface MobileToolAction {
    readonly canApply: boolean;
    readonly instruction: string;
    readonly label: string;
    readonly onApply: () => void;
    readonly onCancel?: () => void;
}

/**
 * Exposes a shared explicit mobile confirmation action for non-road tools.
 *
 * Canvas touch movement only updates existing semantic hover selections.
 * This component invokes the same store actions as the desktop pointer input.
 */
export function MobileToolActions(): ReactElement | null {
    const action: MobileToolAction | null = useMobileToolAction();

    if (action === null) {
        return null;
    }

    return (
        <section aria-label="Editor tool actions" className={styles.root}>
            <p className={styles.instruction}>{action.instruction}</p>
            <div className={styles.actions}>
                {action.onCancel === undefined ? null : (
                    <button
                        aria-label="Cancel tool operation"
                        type="button"
                        onClick={action.onCancel}
                    >
                        Cancel
                    </button>
                )}
                <button
                    className={styles.primary}
                    disabled={!action.canApply}
                    type="button"
                    onClick={action.onApply}
                >
                    {action.label}
                </button>
            </div>
        </section>
    );
}

function useMobileToolAction(): MobileToolAction | null {
    const isLaneConnectorActive = useLaneConnectorStore(
        (state) => state.isActive,
    );
    const depotToolMode = useDepotToolStore((state) => state.mode);
    const depotPlacement = useDepotPlacementPreview();
    const depotRemovalTarget = useDepotRemovalTarget();
    const workZonePlacement = useWorkZonePreview();
    const trafficSignEditMode: TrafficSignEditMode | null = useRoadEditorStore(
        (state) => state.trafficSignEditMode,
    );
    const hoveredTrafficSignApproach = useRoadEditorStore(
        (state) => state.hoveredTrafficSignApproach,
    );
    const crosswalkEditMode = useRoadEditorStore(
        (state) => state.crosswalkEditMode,
    );
    const hoveredCrosswalkApproach = useRoadEditorStore(
        (state) => state.hoveredCrosswalkApproach,
    );
    const selectedSegmentCrosswalkId = useRoadEditorStore(
        (state) => state.selectedSegmentCrosswalkId,
    );
    const trafficControlMarkingEditMode: TrafficControlMarkingEditMode | null =
        useRoadEditorStore((state) => state.trafficControlMarkingEditMode);
    const hoveredTrafficControlMarking = useRoadEditorStore(
        (state) => state.hoveredTrafficControlMarking,
    );
    const isLongitudinalMarkingToolActive: boolean = useRoadEditorStore(
        (state) => state.isLongitudinalMarkingToolActive,
    );
    const hoveredLongitudinalMarking = useRoadEditorStore(
        (state) => state.hoveredLongitudinalMarking,
    );
    const longitudinalMarkingAnchor = useRoadEditorStore(
        (state) => state.longitudinalMarkingAnchor,
    );
    const longitudinalMarkingSettings = useRoadEditorStore(
        (state) => state.longitudinalMarkingSettings,
    );
    const isRoadRemovalToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadRemovalToolActive,
    );
    const isRoadUpgradeActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive && state.isRoadUpgradeMode,
    );
    const upgradeRoadAtPoint = useRoadEditorStore(
        (state) => state.upgradeRoadAtPoint,
    );
    const isLaneMovementToolActive: boolean = useRoadEditorStore(
        (state) => state.isLaneMovementToolActive,
    );
    const pavementWordEditMode: PavementWordEditorMode | null =
        useRoadEditorStore((state) => state.pavementWordEditMode);
    const hoveredPavementWord: PavementWordSelection | null =
        useRoadEditorStore((state) => state.hoveredPavementWord);
    const selectedPavementWordId: string | null = useRoadEditorStore(
        (state) => state.selectedPavementWordId,
    );
    const isSpeedLimitToolActive: boolean = useRoadEditorStore(
        (state) => state.isSpeedLimitToolActive,
    );
    const setSpeedLimitAtPoint = useRoadEditorStore(
        (state) => state.setSpeedLimitAtPoint,
    );
    const hoveredRoadSegment = useRoadEditorStore(
        (state) => state.hoveredRoadSegment,
    );
    const network = useRoadEditorStore((state) => state.network);
    const targetPoint: RoadPoint | null = useTouchPointerPresentationStore(
        (state) => state.targetPoint,
    );
    const laneGraph: LaneGraph = useMemo(
        () => buildLaneGraph(network),
        [network],
    );
    const routeSelectionMode: RouteSelectionMode = useVehicleRoutingStore(
        (state) => state.selectionMode,
    );
    const placeTrafficSign = useRoadEditorStore(
        (state) => state.placeTrafficSign,
    );
    const editCrosswalk = useRoadEditorStore((state) => state.editCrosswalk);
    const cancelCrosswalkSelection = useRoadEditorStore(
        (state) => state.cancelCrosswalkSelection,
    );
    const editTrafficControlMarking = useRoadEditorStore(
        (state) => state.editTrafficControlMarking,
    );
    const cancelTrafficControlMarkingSelection = useRoadEditorStore(
        (state) => state.cancelTrafficControlMarkingSelection,
    );
    const editLongitudinalMarking = useRoadEditorStore(
        (state) => state.editLongitudinalMarking,
    );
    const cancelLongitudinalMarkingAnchor = useRoadEditorStore(
        (state) => state.cancelLongitudinalMarkingAnchor,
    );
    const removeRoadAtPoint = useRoadEditorStore(
        (state) => state.removeRoadAtPoint,
    );
    const selectLaneMovementOwner = useRoadEditorStore(
        (state) => state.selectLaneMovementOwner,
    );
    const editPavementWord = useRoadEditorStore(
        (state) => state.editPavementWord,
    );
    const cancelPavementWordSelection = useRoadEditorStore(
        (state) => state.cancelPavementWordSelection,
    );
    const setStart = useVehicleRoutingStore((state) => state.setStart);
    const setDestination = useVehicleRoutingStore(
        (state) => state.setDestination,
    );

    const lanePosition: LanePositionSelection | null =
        targetPoint === null
            ? null
            : findClosestLanePosition(laneGraph.lanes, targetPoint);

    // A route endpoint is a single choice, so it pauses the active tool.
    if (routeSelectionMode !== 'none') {
        return {
            canApply: lanePosition !== null,
            instruction:
                lanePosition === null
                    ? 'Position a route lane target'
                    : 'Review the highlighted route lane',
            label:
                routeSelectionMode === 'start'
                    ? 'Confirm route start'
                    : 'Confirm route destination',
            onApply: () => {
                if (lanePosition === null) {
                    return;
                }

                const position = {
                    distance: lanePosition.distance,
                    laneId: lanePosition.laneId,
                };
                if (routeSelectionMode === 'start') {
                    setStart(position);
                    return;
                }
                setDestination(position);
            },
        };
    }

    if (isLaneConnectorActive) {
        return null;
    }

    if (depotToolMode === 'work-zone') {
        return {
            canApply: workZonePlacement?.error === null,
            instruction: 'Position the work zone beside a road',
            label: 'Set up work zone',
            onApply: () => {
                if (targetPoint !== null) applyDepotTool(targetPoint);
            },
        };
    }

    if (depotToolMode !== null) {
        const isPlacing: boolean = depotToolMode === 'place';

        return {
            canApply: isPlacing
                ? depotPlacement?.error === null
                : depotRemovalTarget !== null,
            instruction: isPlacing
                ? 'Position the depot beside a road'
                : depotRemovalTarget === null
                  ? 'Position a depot target'
                  : 'Review the highlighted depot',
            label: isPlacing ? 'Place depot' : 'Remove depot',
            onApply: () => {
                if (targetPoint !== null) {
                    applyDepotTool(targetPoint);
                }
            },
        };
    }

    if (trafficSignEditMode !== null) {
        return {
            canApply: hoveredTrafficSignApproach !== null,
            instruction:
                hoveredTrafficSignApproach === null
                    ? 'Position a valid road approach'
                    : 'Review the highlighted road approach',
            label: getTrafficSignActionLabel(trafficSignEditMode),
            onApply: () => {
                if (hoveredTrafficSignApproach !== null) {
                    placeTrafficSign(hoveredTrafficSignApproach);
                }
            },
        };
    }

    if (crosswalkEditMode !== null) {
        return {
            canApply:
                hoveredCrosswalkApproach !== null &&
                (crosswalkEditMode === 'restore-crosswalk' ||
                    hoveredCrosswalkApproach.isEligible),
            instruction:
                hoveredCrosswalkApproach === null
                    ? 'Position a valid crossing target'
                    : 'Review the highlighted crossing target',
            label: getCrosswalkActionLabel(
                crosswalkEditMode,
                selectedSegmentCrosswalkId !== null,
            ),
            onApply: () => {
                if (hoveredCrosswalkApproach !== null) {
                    editCrosswalk(hoveredCrosswalkApproach);
                }
            },
            onCancel:
                selectedSegmentCrosswalkId === null
                    ? undefined
                    : cancelCrosswalkSelection,
        };
    }

    if (trafficControlMarkingEditMode !== null) {
        return {
            canApply: hoveredTrafficControlMarking !== null,
            instruction:
                hoveredTrafficControlMarking === null
                    ? 'Position a valid marking target'
                    : 'Review the highlighted marking target',
            label: getTrafficControlMarkingActionLabel(
                trafficControlMarkingEditMode,
            ),
            onApply: () => {
                if (hoveredTrafficControlMarking !== null) {
                    editTrafficControlMarking(hoveredTrafficControlMarking);
                }
            },
            onCancel: cancelTrafficControlMarkingSelection,
        };
    }

    if (pavementWordEditMode !== null) {
        const isMoveSelection =
            pavementWordEditMode.action === 'move' &&
            selectedPavementWordId === null &&
            hoveredPavementWord?.isExisting === true;
        const canApply =
            hoveredPavementWord !== null &&
            (pavementWordEditMode.action === 'remove' ||
                isMoveSelection ||
                hoveredPavementWord.error === null);

        return {
            canApply,
            instruction:
                hoveredPavementWord === null
                    ? 'Position a pavement word target'
                    : hoveredPavementWord.error === null || isMoveSelection
                      ? 'Review the highlighted pavement word'
                      : 'Choose a valid lane position',
            label: getPavementWordActionLabel(
                pavementWordEditMode,
                isMoveSelection,
            ),
            onApply: () => {
                if (hoveredPavementWord !== null && canApply) {
                    editPavementWord(hoveredPavementWord);
                }
            },
            onCancel:
                selectedPavementWordId === null
                    ? undefined
                    : cancelPavementWordSelection,
        };
    }

    if (isLongitudinalMarkingToolActive) {
        const isSectionStart: boolean =
            longitudinalMarkingSettings.scope === 'section' &&
            longitudinalMarkingAnchor === null;
        return {
            canApply: hoveredLongitudinalMarking !== null,
            instruction:
                hoveredLongitudinalMarking === null
                    ? 'Position a lane boundary target'
                    : 'Review the highlighted lane boundary',
            label: isSectionStart
                ? 'Set section start'
                : longitudinalMarkingSettings.scope === 'section'
                  ? 'Apply section'
                  : 'Apply marking',
            onApply: () => {
                if (hoveredLongitudinalMarking !== null) {
                    editLongitudinalMarking(hoveredLongitudinalMarking);
                }
            },
            onCancel:
                longitudinalMarkingAnchor === null
                    ? undefined
                    : cancelLongitudinalMarkingAnchor,
        };
    }

    if (isRoadUpgradeActive) {
        return {
            canApply: hoveredRoadSegment !== null,
            instruction:
                hoveredRoadSegment === null
                    ? 'Position a road section target'
                    : 'Review the highlighted road section',
            label: 'Upgrade road',
            onApply: () => {
                if (targetPoint !== null) {
                    upgradeRoadAtPoint(targetPoint);
                }
            },
        };
    }

    if (isRoadRemovalToolActive) {
        return {
            canApply: hoveredRoadSegment !== null,
            instruction:
                hoveredRoadSegment === null
                    ? 'Position a road section target'
                    : 'Review the highlighted road section',
            label: 'Remove road',
            onApply: () => {
                if (targetPoint !== null) {
                    removeRoadAtPoint(targetPoint);
                }
            },
        };
    }

    if (isSpeedLimitToolActive) {
        return {
            canApply: hoveredRoadSegment !== null,
            instruction:
                hoveredRoadSegment === null
                    ? 'Position a road target'
                    : 'Review the highlighted road',
            label: 'Set speed limit',
            onApply: () => {
                if (targetPoint !== null) {
                    setSpeedLimitAtPoint(targetPoint);
                }
            },
        };
    }

    const laneMovementOwner: LaneMovementOwner | null =
        findEditableLaneMovementOwner(laneGraph, lanePosition?.laneId);

    if (isLaneMovementToolActive) {
        return {
            canApply: laneMovementOwner !== null,
            instruction:
                laneMovementOwner === null
                    ? 'Position an incoming lane near a junction'
                    : 'Review the highlighted incoming lane',
            label: 'Select lane',
            onApply: () => {
                if (laneMovementOwner !== null) {
                    selectLaneMovementOwner(laneMovementOwner);
                }
            },
        };
    }

    return null;
}

function getTrafficSignActionLabel(mode: TrafficSignEditMode): string {
    if (mode === 'remove') {
        return 'Remove sign';
    }

    return mode === 'stop' ? 'Place STOP sign' : 'Place YIELD sign';
}

function getCrosswalkActionLabel(
    mode: ReturnType<typeof useRoadEditorStore.getState>['crosswalkEditMode'],
    hasSelectedCrossing: boolean,
): string {
    switch (mode) {
        case 'move-crosswalk':
            return hasSelectedCrossing ? 'Move crossing' : 'Select crossing';
        case 'place-crosswalk':
            return 'Place crossing';
        case 'remove-crosswalk':
            return 'Remove crossing';
        case 'restore-crosswalk':
            return 'Restore automatic';
        case null:
            return 'Apply crossing';
    }
}

function getTrafficControlMarkingActionLabel(
    mode: TrafficControlMarkingEditMode,
): string {
    if (mode.action === 'restore') {
        return 'Restore automatic';
    }

    return `${mode.action[0].toUpperCase()}${mode.action.slice(1)} ${mode.type.toUpperCase()} line`;
}

function getPavementWordActionLabel(
    mode: PavementWordEditorMode,
    isMoveSelection: boolean,
): string {
    const label: string = mode.templateId.replaceAll('_', ' ');
    if (mode.action === 'remove') {
        return `Remove ${label}`;
    }
    if (mode.action === 'move' && !isMoveSelection) {
        return `Move ${label}`;
    }
    return `Place ${label}`;
}
