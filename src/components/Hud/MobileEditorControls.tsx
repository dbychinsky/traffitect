import type { ReactElement } from 'react';
import type { RoadPoint } from '#/roads/model';
import { getTouchConstructionPoint } from '#/scene/input/fixedCrosshairPosition';
import { editorConstructionController } from '#/scene/input/editorConstructionController';
import {
    useCameraCommandStore,
    type CameraCommandType,
} from '#/scene/camera/cameraCommandStore';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useHudStore } from '#/state/hudStore';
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
    const mode = useConstructionInputStore((state) => state.mode);
    const selectMode = useConstructionInputStore((state) => state.selectMode);
    const offsetDistance: number = useConstructionInputStore(
        (state) => state.offsetDistance,
    );
    const setOffsetDistance = useConstructionInputStore(
        (state) => state.setOffsetDistance,
    );
    const activeCategory = useHudStore((state) => state.activeCategory);

    function confirmConstruction(): void {
        const point: RoadPoint | null = getTouchConstructionPoint();

        if (point !== null) {
            editorConstructionController.confirm(point);
        }
    }

    return (
        <>
            <section
                aria-label="Camera controls"
                className={styles.cameraControls}
                data-road-construction={isRoadToolActive}
            >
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
            </section>
            {isRoadToolActive ? (
                <section
                    aria-label="Road construction actions"
                    className={styles.constructionActions}
                >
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
                </section>
            ) : null}
            {import.meta.env.DEV &&
            !isRoadToolActive &&
            activeCategory === null ? (
                <section
                    aria-label="Touch construction prototype"
                    className={styles.modeControl}
                >
                    <span>Touch input</span>
                    <div className={styles.modeOptions}>
                        <button
                            aria-pressed={mode === 'offset-pointer'}
                            type="button"
                            onClick={() => selectMode('offset-pointer')}
                        >
                            Offset pointer
                        </button>
                        <button
                            aria-pressed={mode === 'fixed-crosshair'}
                            type="button"
                            onClick={() => selectMode('fixed-crosshair')}
                        >
                            Fixed crosshair
                        </button>
                    </div>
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
                </section>
            ) : null}
        </>
    );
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
