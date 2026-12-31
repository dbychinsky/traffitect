import { Color, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { createMedicalCenter } from '#/scene/scenery/medicalCenterGeometry';
import { sceneColors } from '#/shared/theme/colors';

describe('medical center signage', () => {
    it('places the lettering upright on the front of the canopy roof', () => {
        const geometry = createMedicalCenter();
        const found: boolean = hasColoredVertex(
            geometry,
            sceneColors.sceneryTrim,
            (x, y, z) =>
                x > -2.2 &&
                x < -0.7 &&
                y > 0.86 &&
                y < 0.94 &&
                z > -2.8 &&
                z < -2.77,
        );
        expect(found).toBe(true);
        geometry.dispose();
    });

    it('does not place a second emblem on the emergency wing', () => {
        const geometry = createMedicalCenter();
        const found: boolean = hasColoredVertex(
            geometry,
            sceneColors.roadSignRed,
            (x, y, z) =>
                x > -2.7 &&
                x < -2.2 &&
                y > 0.5 &&
                y < 0.8 &&
                z > -1.19 &&
                z < -1.15,
        );
        expect(found).toBe(false);
        geometry.dispose();
    });

    it('places the flag bracket beside the parking-side emblem', () => {
        const geometry = createMedicalCenter();
        const found: boolean = hasColoredVertex(
            geometry,
            sceneColors.serviceMetal,
            (x, y, z) =>
                x > 0.45 &&
                x < 0.9 &&
                y > 1.03 &&
                y < 1.06 &&
                z > 1.1 &&
                z < 1.14,
        );
        expect(found).toBe(true);
        geometry.dispose();
    });
});

function hasColoredVertex(
    geometry: BufferGeometry,
    color: string,
    isInRegion: (x: number, y: number, z: number) => boolean,
): boolean {
    const expected = new Color(color);
    const positions = geometry.getAttribute('position');
    const colors = geometry.getAttribute('color');
    return Array.from({ length: positions.count }, (_, index) => index).some(
        (index) =>
            isInRegion(
                positions.getX(index),
                positions.getY(index),
                positions.getZ(index),
            ) &&
            Math.abs(colors.getX(index) - expected.r) < 0.001 &&
            Math.abs(colors.getY(index) - expected.g) < 0.001 &&
            Math.abs(colors.getZ(index) - expected.b) < 0.001,
    );
}
