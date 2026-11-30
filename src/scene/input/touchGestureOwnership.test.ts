import { describe, expect, it } from 'vitest';
import { TouchGestureOwnership } from '#/scene/input/touchGestureOwnership';

describe('TouchGestureOwnership', () => {
    it('assigns a single touch to editor targeting when allowed', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        expect(ownership.begin(1, true)).toBe('editor-targeting');
        expect(ownership.isEditorOwner(1)).toBe(true);
    });

    it('assigns a single touch to camera navigation without a target tool', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        expect(ownership.begin(1, false)).toBe('single-camera');
        expect(ownership.isCameraOwner()).toBe(true);
    });

    it('transfers editor targeting to multi-touch camera navigation', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        ownership.begin(1, true);

        expect(ownership.begin(2, true)).toBe('multi-camera');
        expect(ownership.isEditorOwner(1)).toBe(false);
        expect(ownership.isCameraOwner()).toBe(true);
    });

    it('promotes a single editor-targeting drag to camera navigation', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        ownership.begin(1, true);

        expect(ownership.promoteEditorTargetingToCamera(1)).toBe(
            'single-camera',
        );
        expect(ownership.isCameraOwner()).toBe(true);
    });

    it('does not promote editor targeting when multiple pointers are active', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        ownership.begin(1, true);
        ownership.begin(2, true);

        expect(ownership.promoteEditorTargetingToCamera(1)).toBe(
            'multi-camera',
        );
    });

    it('does not restore editor ownership while a remaining finger is down', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        ownership.begin(1, true);
        ownership.begin(2, true);

        expect(ownership.end(2)).toBe('waiting-for-release');
        expect(ownership.isEditorOwner(1)).toBe(false);
        expect(ownership.isWaitingForRelease()).toBe(true);
    });

    it('waits for all pointers to end after multi-touch navigation', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        ownership.begin(1, true);
        ownership.begin(2, true);

        expect(ownership.end(2)).toBe('waiting-for-release');
        expect(ownership.isWaitingForRelease()).toBe(true);
        expect(ownership.begin(3, true)).toBe('waiting-for-release');
        expect(ownership.end(1)).toBe('waiting-for-release');
        expect(ownership.end(2)).toBe('waiting-for-release');
        expect(ownership.end(3)).toBe('idle');
    });

    it('keeps camera ownership deterministic with additional pointers', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        ownership.begin(1, false);
        ownership.begin(2, false);

        expect(ownership.begin(3, false)).toBe('multi-camera');
        expect(ownership.isCameraOwner()).toBe(true);
    });

    it('clears ownership after an interrupted gesture', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        ownership.begin(1, true);
        ownership.begin(2, true);
        ownership.reset();

        expect(ownership.begin(3, true)).toBe('editor-targeting');
    });
});
