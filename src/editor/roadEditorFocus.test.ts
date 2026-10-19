import { describe, expect, it } from 'vitest';
import {
    focusRoadEditorSurface,
    registerRoadEditorFocusSurface,
} from './roadEditorFocus';

describe('road editor focus surface', () => {
    it('focuses the registered canvas without requiring a selector lookup', () => {
        const surface = document.createElement('canvas');
        surface.tabIndex = -1;
        document.body.append(surface);
        const unregister = registerRoadEditorFocusSurface(surface);

        try {
            focusRoadEditorSurface();
            expect(document.activeElement).toBe(surface);
        } finally {
            unregister();
            surface.remove();
        }
    });
});
