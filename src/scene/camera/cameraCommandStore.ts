import { create, type StoreApi, type UseBoundStore } from 'zustand';

/**
 * Identifies a semantic camera operation requested outside the canvas.
 */
export type CameraCommandType =
    | 'pan-down'
    | 'pan-left'
    | 'pan-right'
    | 'pan-up'
    | 'rotate-left'
    | 'rotate-right'
    | 'zoom-in'
    | 'zoom-out';

/**
 * Identifies one horizontal camera rotation direction.
 */
export type CameraRotationCommandType = Extract<
    CameraCommandType,
    'rotate-left' | 'rotate-right'
>;

/**
 * Returns the azimuth change that matches the apparent map rotation direction.
 */
export function getCameraRotationDelta(
    commandType: CameraRotationCommandType,
    angle: number,
): number {
    return commandType === 'rotate-left' ? -angle : angle;
}

/**
 * Contains one camera operation and a monotonically increasing identifier.
 */
export interface CameraCommand {
    readonly id: number;
    readonly type: CameraCommandType;
}

/**
 * Holds the latest semantic camera command for the scene control adapter.
 */
export interface CameraCommandState {
    readonly command: CameraCommand | null;
    requestCommand: (type: CameraCommandType) => void;
}

/**
 * Bridges HUD camera controls to the canvas-owned camera controller.
 */
export const useCameraCommandStore: UseBoundStore<
    StoreApi<CameraCommandState>
> = create<CameraCommandState>()((set) => {
    let commandId: number = 0;

    return {
        command: null,
        requestCommand: (type: CameraCommandType) => {
            commandId += 1;
            set({ command: Object.freeze({ id: commandId, type }) });
        },
    };
});
