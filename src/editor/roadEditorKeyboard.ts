export type RoadEditorHistoryShortcut = 'undo' | 'redo';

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

function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
        return false;
    }
    return (
        target.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
    );
}
