import { useRoadEditorStore } from '#/state/roadEditorStore';

/**
 * Development helpers exposed on `window.traffitect` for bug reports.
 */
export interface TraffitectDevTools {
    /**
     * Returns the current road network, including traffic signs, as JSON.
     */
    readonly exportNetwork: () => string;
}

declare global {
    interface Window {
        traffitect?: TraffitectDevTools;
    }
}

/**
 * Serializes the current road network so a scene can be reproduced in tests.
 */
export function exportRoadNetworkJson(): string {
    return JSON.stringify(useRoadEditorStore.getState().network, null, 2);
}

/**
 * Exposes `window.traffitect.exportNetwork()` in development builds only.
 *
 * Usage in the browser console: `copy(traffitect.exportNetwork())`.
 */
export function registerDevNetworkExport(): void {
    if (!import.meta.env.DEV) {
        return;
    }

    window.traffitect = { exportNetwork: exportRoadNetworkJson };
}
