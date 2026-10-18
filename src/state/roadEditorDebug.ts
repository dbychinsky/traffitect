import {
    getRoadEditorSnapshot,
    type RoadEditorTestSnapshot,
} from '#/state/roadEditorStore';

export interface RoadEditorTestBridge {
    readonly getSnapshot: () => RoadEditorTestSnapshot;
}

declare global {
    interface Window {
        __TRAFFITECT_TEST__?: RoadEditorTestBridge;
    }
}

/** Installs the read-only development bridge used by manual diagnostics. */
export function installRoadEditorTestBridge(): () => void {
    window.__TRAFFITECT_TEST__ = { getSnapshot: getRoadEditorSnapshot };
    return () => {
        delete window.__TRAFFITECT_TEST__;
    };
}
