export type RoadEditorHistoryShortcut = 'undo' | 'redo';

/** Provides editor actions invoked by keyboard commands. */
export interface RoadEditorKeyboardActions {
    readonly handleEscape: () => void;
    readonly undo: () => void;
    readonly redo: () => void;
}

/** Identifies the command captured by the development keyboard trace. */
export type RoadEditorKeyboardTraceCommand =
    'escape' | 'undo' | 'redo' | 'none';

/** Describes the latest editor keyboard event without recording user text. */
export interface RoadEditorKeyboardTrace {
    readonly key: string;
    readonly code: string;
    readonly command: RoadEditorKeyboardTraceCommand;
    readonly handled: boolean;
    readonly defaultPreventedBefore: boolean;
    readonly defaultPreventedAfter: boolean;
    readonly target: 'editable' | 'button' | 'scene' | 'other';
}

/** Returns an editor history command only for supported non-editable shortcuts. */
export function getRoadEditorHistoryShortcut(
    event: KeyboardEvent,
): RoadEditorHistoryShortcut | undefined {
    if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        isRoadEditorEditableTarget(event.target) ||
        event.altKey
    ) {
        return undefined;
    }
    const key = event.key.toLowerCase();
    const isUndoKey = event.code === 'KeyZ' || key === 'z';
    const isRedoKey = event.code === 'KeyY' || key === 'y';
    if (event.metaKey && isUndoKey) {
        return event.shiftKey ? 'redo' : 'undo';
    }
    if (event.ctrlKey && isUndoKey) {
        return event.shiftKey ? 'redo' : 'undo';
    }
    if (event.ctrlKey && !event.metaKey && isRedoKey) {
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
    onTrace?: (trace: RoadEditorKeyboardTrace) => void,
): () => void {
    const handleKeyDown = (event: KeyboardEvent): void => {
        const defaultPreventedBefore = event.defaultPrevented;
        const command =
            event.key === 'Escape'
                ? 'escape'
                : (getRoadEditorHistoryShortcut(event) ?? 'none');
        const targetKind = getRoadEditorKeyboardTargetKind(event.target);
        const handled = handleRoadEditorKeyDown(event, actions);
        if (
            onTrace !== undefined &&
            (command !== 'none' || event.ctrlKey || event.metaKey)
        ) {
            onTrace({
                key: event.key,
                code: event.code,
                command,
                handled,
                defaultPreventedBefore,
                defaultPreventedAfter: event.defaultPrevented,
                target: targetKind,
            });
        }
    };
    target.addEventListener('keydown', handleKeyDown);
    return () => target.removeEventListener('keydown', handleKeyDown);
}

/** Returns whether a keyboard target is an editable HTML control. */
export function isRoadEditorEditableTarget(
    target: EventTarget | null,
): boolean {
    if (!(target instanceof HTMLElement)) {
        return false;
    }
    return (
        target.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
    );
}

function getRoadEditorKeyboardTargetKind(
    target: EventTarget | null,
): RoadEditorKeyboardTrace['target'] {
    if (isRoadEditorEditableTarget(target)) {
        return 'editable';
    }
    if (target instanceof HTMLButtonElement) {
        return 'button';
    }
    if (target instanceof HTMLCanvasElement || target === document.body) {
        return 'scene';
    }
    return 'other';
}
