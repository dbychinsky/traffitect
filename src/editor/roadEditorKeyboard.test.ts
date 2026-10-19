import { beforeEach, describe, expect, it } from 'vitest';
import {
    getRoadEditorHistoryShortcut,
    registerRoadEditorKeyboardShortcuts,
} from './roadEditorKeyboard';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('road editor history shortcuts', () => {
    beforeEach(() => {
        useRoadEditorStore.getState().reset();
        useRoadEditorStore.getState().selectTool('road');
    });

    it.each([
        [{ key: 'z', ctrlKey: true }, 'undo'],
        [{ key: 'z', metaKey: true }, 'undo'],
        [{ key: 'z', ctrlKey: true, shiftKey: true }, 'redo'],
        [{ key: 'z', metaKey: true, shiftKey: true }, 'redo'],
        [{ key: 'y', ctrlKey: true }, 'redo'],
    ])('maps %j to %s', (init, expected) => {
        const event = new KeyboardEvent('keydown', init);

        expect(getRoadEditorHistoryShortcut(event)).toBe(expected);
    });

    it('ignores repeated and modified shortcuts', () => {
        expect(
            getRoadEditorHistoryShortcut(
                new KeyboardEvent('keydown', {
                    key: 'z',
                    ctrlKey: true,
                    repeat: true,
                }),
            ),
        ).toBeUndefined();
        expect(
            getRoadEditorHistoryShortcut(
                new KeyboardEvent('keydown', {
                    key: 'z',
                    ctrlKey: true,
                    altKey: true,
                }),
            ),
        ).toBeUndefined();
    });

    it('uses physical key codes when the active keyboard layout changes key text', () => {
        expect(
            getRoadEditorHistoryShortcut(
                new KeyboardEvent('keydown', {
                    code: 'KeyZ',
                    key: 'я',
                    ctrlKey: true,
                }),
            ),
        ).toBe('undo');
        expect(
            getRoadEditorHistoryShortcut(
                new KeyboardEvent('keydown', {
                    code: 'KeyY',
                    key: 'н',
                    ctrlKey: true,
                }),
            ),
        ).toBe('redo');
    });

    it('leaves editable controls on native undo and redo', () => {
        const input = document.createElement('input');
        document.body.append(input);
        let shortcut: ReturnType<typeof getRoadEditorHistoryShortcut>;
        input.addEventListener('keydown', (event) => {
            shortcut = getRoadEditorHistoryShortcut(event);
        });

        input.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }),
        );

        expect(shortcut).toBeUndefined();
    });

    it('dispatches window shortcuts through the editor history actions', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        const unregister = registerRoadEditorKeyboardShortcuts(window, {
            handleEscape: editor.handleEscape,
            redo: editor.redo,
            undo: editor.undo,
        });

        try {
            const undoEvent = new KeyboardEvent('keydown', {
                cancelable: true,
                key: 'z',
                ctrlKey: true,
            });
            window.dispatchEvent(undoEvent);
            expect(undoEvent.defaultPrevented).toBe(true);
            expect(
                Object.keys(useRoadEditorStore.getState().network.segments),
            ).toEqual([]);

            const redoEvent = new KeyboardEvent('keydown', {
                cancelable: true,
                key: 'z',
                ctrlKey: true,
                shiftKey: true,
            });
            window.dispatchEvent(redoEvent);
            expect(
                Object.keys(useRoadEditorStore.getState().network.segments),
            ).toEqual(['segment-1']);
        } finally {
            unregister();
        }
    });

    it('restores history from a real-layout window shortcut event', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        const unregister = registerRoadEditorKeyboardShortcuts(window, {
            handleEscape: editor.handleEscape,
            redo: editor.redo,
            undo: editor.undo,
        });

        try {
            const undoEvent = new KeyboardEvent('keydown', {
                cancelable: true,
                code: 'KeyZ',
                key: 'я',
                ctrlKey: true,
            });
            window.dispatchEvent(undoEvent);
            expect(undoEvent.defaultPrevented).toBe(true);
            expect(
                Object.keys(useRoadEditorStore.getState().network.segments),
            ).toEqual([]);
        } finally {
            unregister();
        }
    });
});
