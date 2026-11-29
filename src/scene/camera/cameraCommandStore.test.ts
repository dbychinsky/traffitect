import { describe, expect, it } from 'vitest';
import { getCameraRotationDelta } from '#/scene/camera/cameraCommandStore';

describe('camera rotation command direction', () => {
    it('rotates the map in the direction named by the mobile control', () => {
        const angle: number = Math.PI / 12;

        expect(getCameraRotationDelta('rotate-left', angle)).toBe(-angle);
        expect(getCameraRotationDelta('rotate-right', angle)).toBe(angle);
    });
});
