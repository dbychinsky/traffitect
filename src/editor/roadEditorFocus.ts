let roadEditorFocusSurface: HTMLElement | undefined;

/** Registers the scene surface that should receive focus after pointer-based tool changes. */
export function registerRoadEditorFocusSurface(
    surface: HTMLElement,
): () => void {
    roadEditorFocusSurface = surface;
    return () => {
        if (roadEditorFocusSurface === surface) {
            roadEditorFocusSurface = undefined;
        }
    };
}

/** Moves focus to the editor surface without changing the page scroll position. */
export function focusRoadEditorSurface(): void {
    roadEditorFocusSurface?.focus({ preventScroll: true });
}
