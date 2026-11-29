/**
 * Names only the persistent settings owned by Traffitect.
 */
export const APP_PREFERENCE_STORAGE_KEYS = {
    constructionInput: 'traffitect.construction-input.v1',
    hudWindows: 'traffitect.hud-windows.v1',
    interfaceLayout: 'traffitect.interface-layout.v1',
} as const;

/**
 * Removes persisted Traffitect preferences without touching other site data.
 */
export function clearAppPreferences(): boolean {
    try {
        for (const key of Object.values(APP_PREFERENCE_STORAGE_KEYS)) {
            window.localStorage.removeItem(key);
        }
        return true;
    } catch {
        return false;
    }
}
