import { useState, type ReactElement } from 'react';
import type { RoadPoint } from '#/roads/model';
import { InterfaceModeControl } from '#/components/Hud/InterfaceModeControl';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import { getTouchConstructionPoint } from '#/scene/input/fixedCrosshairPosition';
import { editorConstructionController } from '#/scene/input/editorConstructionController';
import {
    useCameraCommandStore,
    type CameraCommandType,
} from '#/scene/camera/cameraCommandStore';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useTouchPointerPresentationStore } from '#/state/touchPointerPresentationStore';
import { useTouchGestureStore } from '#/state/touchGestureStore';
import styles from './MobileEditorControls.module.css';

/**
 * Provides one-finger camera and explicit construction actions.
 */
export function MobileEditorControls(): ReactElement {
    const requestCameraCommand: (type: CameraCommandType) => void =
        useCameraCommandStore((state) => state.requestCommand);
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const hasDraft: boolean = useRoadEditorStore(
        (state) => state.draft !== null,
    );
    const draft = useRoadEditorStore((state) => state.draft);
    const touchScreenPoint = useTouchPointerPresentationStore(
        (state) => state.screenPoint,
    );
    const hasTouchPoint: boolean =
        getTouchConstructionPoint() !== null || touchScreenPoint !== null;
    const hasValidConstructionTarget: boolean =
        draft === null
            ? hasTouchPoint
            : draft.previewPoint !== null &&
              draft.previewValidation?.isValid === true;
    const mode = useConstructionInputStore((state) => state.mode);
    const selectMode = useConstructionInputStore((state) => state.selectMode);
    const offsetDistance: number = useConstructionInputStore(
        (state) => state.offsetDistance,
    );
    const setOffsetDistance = useConstructionInputStore(
        (state) => state.setOffsetDistance,
    );
    const isPointerVisible: boolean = useConstructionInputStore(
        (state) => state.isPointerVisible,
    );
    const setPointerVisible = useConstructionInputStore(
        (state) => state.setPointerVisible,
    );
    const isTouchGestureActive = useTouchGestureStore(
        (state) => state.isActive,
    );
    const [isCameraExpanded, setCameraExpanded] = useState(false);
    const [isTouchOptionsExpanded, setTouchOptionsExpanded] = useState(false);
    const constructionInstruction: string = getConstructionInstruction(
        isRoadToolActive,
        hasDraft,
    );

    function confirmConstruction(): void {
        const point: RoadPoint | null = getTouchConstructionPoint();

        if (point !== null) {
            editorConstructionController.confirm(point);
        }
    }

    return (
        <>
            <ManagedHudPanel
                className={styles.cameraControls}
                defaultPosition={{ x: 305, y: 56 }}
                title="Camera"
                windowId="camera"
            >
                <button
                    aria-expanded={isCameraExpanded}
                    aria-label="Toggle camera controls"
                    className={styles.cameraToggle}
                    type="button"
                    onClick={() => setCameraExpanded(!isCameraExpanded)}
                >
                    Camera
                </button>
                {isCameraExpanded ? (
                    <>
                        <div className={styles.cameraRow}>
                            <CameraButton
                                label="Pan map up"
                                text="↑"
                                type="pan-up"
                                onRequest={requestCameraCommand}
                            />
                            <CameraButton
                                label="Zoom in"
                                text="+"
                                type="zoom-in"
                                onRequest={requestCameraCommand}
                            />
                            <CameraButton
                                label="Zoom out"
                                text="−"
                                type="zoom-out"
                                onRequest={requestCameraCommand}
                            />
                        </div>
                        <div className={styles.cameraRow}>
                            <CameraButton
                                label="Pan map left"
                                text="←"
                                type="pan-left"
                                onRequest={requestCameraCommand}
                            />
                            <CameraButton
                                label="Rotate map left"
                                text="↺"
                                type="rotate-left"
                                onRequest={requestCameraCommand}
                            />
                            <CameraButton
                                label="Rotate map right"
                                text="↻"
                                type="rotate-right"
                                onRequest={requestCameraCommand}
                            />
                            <CameraButton
                                label="Pan map right"
                                text="→"
                                type="pan-right"
                                onRequest={requestCameraCommand}
                            />
                        </div>
                    </>
                ) : null}
            </ManagedHudPanel>
            {isRoadToolActive ? (
                <ManagedHudPanel
                    className={styles.constructionActions}
                    defaultPosition={{ x: 80, y: 600 }}
                    title="Construction"
                    windowId="construction"
                >
                    <p className={styles.constructionInstruction}>
                        {constructionInstruction}
                    </p>
                    <button
                        className={styles.cancelButton}
                        disabled={!hasDraft}
                        type="button"
                        onClick={editorConstructionController.cancel}
                    >
                        Cancel
                    </button>
                    <button
                        className={styles.confirmButton}
                        disabled={!hasValidConstructionTarget}
                        type="button"
                        onClick={confirmConstruction}
                    >
                        Confirm point
                    </button>
                    <button
                        className={styles.finishButton}
                        type="button"
                        onClick={editorConstructionController.finish}
                    >
                        Finish
                    </button>
                </ManagedHudPanel>
            ) : null}
            <ManagedHudPanel
                className={styles.modeControl}
                defaultPosition={{ x: 8, y: 56 }}
                title="Build"
                windowId="touch-settings"
            >
                <button
                    aria-expanded={isTouchOptionsExpanded}
                    aria-label="Toggle touch construction settings"
                    className={styles.touchOptionsToggle}
                    type="button"
                    onClick={() =>
                        setTouchOptionsExpanded(!isTouchOptionsExpanded)
                    }
                >
                    {isTouchOptionsExpanded ? 'Hide options' : 'Options'}
                </button>
                {isTouchOptionsExpanded ? (
                    <>
                        <span>Touch input</span>
                        <div className={styles.modeOptions}>
                            <button
                                aria-pressed={mode === 'offset-pointer'}
                                disabled={isTouchGestureActive}
                                type="button"
                                onClick={() => selectMode('offset-pointer')}
                            >
                                Offset pointer
                            </button>
                            <button
                                aria-pressed={mode === 'fixed-crosshair'}
                                disabled={isTouchGestureActive}
                                type="button"
                                onClick={() => selectMode('fixed-crosshair')}
                            >
                                Fixed crosshair
                            </button>
                        </div>
                        <button
                            aria-pressed={isPointerVisible}
                            className={styles.pointerVisibility}
                            type="button"
                            onClick={() => setPointerVisible(!isPointerVisible)}
                        >
                            {isPointerVisible ? 'Hide pointer' : 'Show pointer'}
                        </button>
                        {mode === 'offset-pointer' ? (
                            <div className={styles.offsetControl}>
                                <span>Offset {offsetDistance} px</span>
                                <button
                                    aria-label="Decrease pointer offset"
                                    disabled={offsetDistance <= 48}
                                    type="button"
                                    onClick={() =>
                                        setOffsetDistance(offsetDistance - 8)
                                    }
                                >
                                    −
                                </button>
                                <button
                                    aria-label="Increase pointer offset"
                                    disabled={offsetDistance >= 120}
                                    type="button"
                                    onClick={() =>
                                        setOffsetDistance(offsetDistance + 8)
                                    }
                                >
                                    +
                                </button>
                            </div>
                        ) : null}
                        <InterfaceModeControl />
                    </>
                ) : null}
            </ManagedHudPanel>
        </>
    );
}

function getConstructionInstruction(
    isRoadToolActive: boolean,
    hasDraft: boolean,
): string {
    if (!isRoadToolActive) {
        return 'Select a road tool';
    }
    return hasDraft ? 'Select next point' : 'Select start point';
}

interface CameraButtonProps {
    readonly label: string;
    readonly onRequest: (type: CameraCommandType) => void;
    readonly text: string;
    readonly type: CameraCommandType;
}

function CameraButton({
    label,
    onRequest,
    text,
    type,
}: CameraButtonProps): ReactElement {
    return (
        <button
            aria-label={label}
            type="button"
            onClick={() => onRequest(type)}
        >
            {text}
        </button>
    );
}
