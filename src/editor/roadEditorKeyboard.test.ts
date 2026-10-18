import { describe, expect, it } from 'vitest';
import { getRoadEditorHistoryShortcut } from './roadEditorKeyboard';

describe('road editor history shortcuts', () => {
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
});
