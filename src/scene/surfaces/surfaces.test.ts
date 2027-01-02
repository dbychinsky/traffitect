import { describe, expect, it } from 'vitest';
import { assembleModel, box } from '#/scene/models/modelParts';
import { getSurfaceKind, SURFACE_INDICES } from '#/scene/surfaces/surfaceKinds';
import { generateSurfaceNoise } from '#/scene/surfaces/surfaceNoise';
import { sceneColors } from '#/shared/theme/colors';

describe('surfaces', () => {
    it('recognises the material of a part by its colour token', () => {
        expect(getSurfaceKind(sceneColors.sceneryBrick)).toBe('brick');
        expect(getSurfaceKind(sceneColors.sceneryWood)).toBe('wood');
        expect(getSurfaceKind(sceneColors.serviceVehiclePaint)).toBe('plain');
    });

    it('keeps the material of each part in a merged model', () => {
        const model = assembleModel([
            box(sceneColors.sceneryBrick, [1, 1, 1], [0, 0, 0]),
            box(sceneColors.sceneryTrim, [1, 1, 1], [0, 1, 0]),
        ]);
        const surface = model.getAttribute('surface');

        expect(surface.count).toBe(model.getAttribute('position').count);
        expect(surface.getX(0)).toBe(SURFACE_INDICES.brick);
        expect(surface.getX(surface.count - 1)).toBe(SURFACE_INDICES.plain);
    });

    it('does not change the mean brightness of a distant surface', () => {
        const size: number = 64;
        const pixels = generateSurfaceNoise(size, 1);
        for (const channel of [0, 1, 2]) {
            let total: number = 0;
            for (let index = channel; index < pixels.length; index += 4) {
                total += pixels[index];
            }
            expect(Math.abs(total / size ** 2 / 255 - 0.5)).toBeLessThan(0.01);
        }
    });
});
