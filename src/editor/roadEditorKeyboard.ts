export type RoadEditorHistoryShortcut = 'undo' | 'redo';

export interface RoadEditorKeyboardActions {
    readonly handleEscape: () => void;
    readonly undo: () => void;
    readonly redo: () => void;
}

/** Returns an editor history command only for supported non-editable shortcuts. */
export function getRoadEditorHistoryShortcut(
    event: KeyboardEvent,
): RoadEditorHistoryShortcut | undefined {
    if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        isEditableTarget(event.target) ||
        event.altKey
    ) {
        return undefined;
    }
    const key = event.key.toLowerCase();
    if (event.metaKey && key === 'z') {
        return event.shiftKey ? 'redo' : 'undo';
    }
    if (event.ctrlKey && key === 'z') {
        return event.shiftKey ? 'redo' : 'undo';
    }
    if (event.ctrlKey && !event.metaKey && key === 'y') {
        return 'redo';
    }
    return undefined;
}

/** Dispatches editor keyboard commands and reports whether the event was handled. */
export function handleRoadEditorKeyDown(
    event: KeyboardEvent,
    actions: RoadEditorKeyboardActions,
): boolean {
    if (event.key === 'Escape') {
        actions.handleEscape();
        return true;
    }
    const command = getRoadEditorHistoryShortcut(event);
    if (command === undefined) {
        return false;
    }
    event.preventDefault();
    if (command === 'redo') {
        actions.redo();
    } else {
        actions.undo();
    }
    return true;
}

/** Registers the editor keyboard boundary and returns its cleanup function. */
export function registerRoadEditorKeyboardShortcuts(
    target: Pick<Window, 'addEventListener' | 'removeEventListener'>,
    actions: RoadEditorKeyboardActions,
): () => void {
    const handleKeyDown = (event: KeyboardEvent): void => {
        handleRoadEditorKeyDown(event, actions);
    };
    target.addEventListener('keydown', handleKeyDown);
    return () => target.removeEventListener('keydown', handleKeyDown);
}

function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
        return false;
    }
    return (
        target.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
    );
}
