import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ROAD_EDITOR_MOUSE_BUTTONS } from './roadEditorCameraControls';

describe('road editor camera controls', () => {
    it('keeps the editor LMB free and preserves existing MMB/RMB controls', () => {
        expect(ROAD_EDITOR_MOUSE_BUTTONS).toEqual({
            LEFT: null,
            MIDDLE: THREE.MOUSE.ROTATE,
            RIGHT: THREE.MOUSE.PAN,
        });
    });
});
