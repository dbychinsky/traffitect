import { useState, type ReactElement } from 'react';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import {
    useCameraCommandStore,
    type CameraCommandType,
} from '#/scene/camera/cameraCommandStore';
import styles from './MobileEditorControls.module.css';

/**
 * Provides a compact expandable window for button-based camera navigation.
 */
export function MobileEditorControls(): ReactElement {
    const requestCameraCommand: (type: CameraCommandType) => void =
        useCameraCommandStore((state) => state.requestCommand);
    const [isCameraExpanded, setCameraExpanded] = useState(false);

    return (
        <ManagedHudPanel
            className={styles.cameraControls}
            defaultCollapsed
            defaultPosition={{ x: 322, y: 72 }}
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
                    <div className={styles.cameraGrid}>
                        <span />
                        <CameraButton
                            label="Pan map up"
                            text="↑"
                            type="pan-up"
                            onRequest={requestCameraCommand}
                        />
                        <span />
                        <CameraButton
                            label="Pan map left"
                            text="←"
                            type="pan-left"
                            onRequest={requestCameraCommand}
                        />
                        <span />
                        <CameraButton
                            label="Pan map right"
                            text="→"
                            type="pan-right"
                            onRequest={requestCameraCommand}
                        />
                        <span />
                        <CameraButton
                            label="Pan map down"
                            text="↓"
                            type="pan-down"
                            onRequest={requestCameraCommand}
                        />
                        <span />
                    </div>
                    <div className={styles.cameraRow}>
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
                    </div>
                </>
            ) : null}
        </ManagedHudPanel>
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
