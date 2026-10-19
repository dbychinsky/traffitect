import {
    getRoadEditorSnapshot,
    type RoadEditorTestSnapshot,
} from '#/state/roadEditorStore';
import type { RoadEditorKeyboardTrace } from '#/editor/roadEditorKeyboard';

export interface RoadEditorTestBridge {
    readonly getSnapshot: () => RoadEditorTestSnapshot;
    readonly getKeyboardTrace: () => RoadEditorKeyboardTrace | undefined;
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
    };
    return () => {
        bridgeInstalled = false;
        lastKeyboardTrace = undefined;
        delete window.__TRAFFITECT_TEST__;
    };
}
