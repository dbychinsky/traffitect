import {
    getRoadEditorSnapshot,
    type RoadEditorTestSnapshot,
} from '#/state/roadEditorStore';
import type { RoadEditorKeyboardTrace } from '#/editor/roadEditorKeyboard';
import type { RoadSnapTarget } from '#/editor/roadEndpointSnapping';

export interface RoadEditorTestBridge {
    readonly getSnapshot: () => RoadEditorTestSnapshot;
    readonly getKeyboardTrace: () => RoadEditorKeyboardTrace | undefined;
    readonly getSnapTarget: () => RoadSnapTarget | undefined;
}

let bridgeInstalled = false;
let lastKeyboardTrace: RoadEditorKeyboardTrace | undefined;

/** Records the last editor shortcut event while the development bridge is installed. */
export function recordRoadEditorKeyboardTrace(
    trace: RoadEditorKeyboardTrace,
): void {
    if (bridgeInstalled) {
        lastKeyboardTrace = trace;
    }
}

/** Returns the last recorded editor shortcut event for manual diagnosis. */
export function getRoadEditorKeyboardTrace():
    RoadEditorKeyboardTrace | undefined {
    return lastKeyboardTrace;
}

/** Returns the current scene snap target for manual Canvas diagnostics. */
export function getRoadEditorSnapTarget(): RoadSnapTarget | undefined {
    return getRoadEditorSnapshot().snapTarget;
}

declare global {
    interface Window {
        __TRAFFITECT_TEST__?: RoadEditorTestBridge;
    }
}

/** Installs the read-only development bridge used by manual diagnostics. */
export function installRoadEditorTestBridge(): () => void {
    bridgeInstalled = true;
    lastKeyboardTrace = undefined;
    window.__TRAFFITECT_TEST__ = {
        getKeyboardTrace: getRoadEditorKeyboardTrace,
        getSnapshot: getRoadEditorSnapshot,
        getSnapTarget: getRoadEditorSnapTarget,
    };
    return () => {
        bridgeInstalled = false;
        lastKeyboardTrace = undefined;
        delete window.__TRAFFITECT_TEST__;
    };
}
