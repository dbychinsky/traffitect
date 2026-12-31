import { describe, expect, it } from 'vitest';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import {
    getSceneryAsphaltModel,
    getSceneryModel,
} from '#/scene/scenery/sceneryGeometry';
import { SCENERY_KINDS, type SceneryKind } from '#/scenery/scenery';
import type { DetailLevel } from '#/scene/lod/detailLevels';

const PARKING_KINDS: readonly SceneryKind[] = [
    'department-store',
    'fire-station-complex',
    'medical-center',
    'parking-lot',
    'parking-entrance',
    'police-station',
    'shop-forecourt',
    'station-apron',
    'driveway',
];

describe('parking asphalt surfaces', () => {
    it.each([0, 1, 2] as const)(
        'covers the fire station rear yard at detail level %s',
        (level) => {
            const model = getSceneryAsphaltModel('fire-station-complex', 0);
            if (model === null) throw new Error('Expected parking asphalt.');
            const material = new MeshBasicMaterial({ side: DoubleSide });
            const mesh = new Mesh(model.levels[level], material);
            for (const [x, z] of [
                [-2.5, 4],
                [2.5, 4],
                [-2.5, 7.4],
                [2.5, 7.4],
                [-2.7, 2],
                [3.05, 2],
                [0, 6],
            ]) {
                const ray = new Raycaster(
                    new Vector3(x, 2, z),
                    new Vector3(0, -1, 0),
                );
                expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
            }
            material.dispose();
        },
    );
    it.each(PARKING_KINDS)(
        'provides a textured surface for %s at every detail level',
        (kind) => {
            for (
                let variant = 0;
                variant < SCENERY_KINDS[kind].variantCount;
                variant += 1
            ) {
                const model = getSceneryAsphaltModel(kind, variant);
                expect(model).not.toBeNull();
                if (model === null)
                    throw new Error('Expected parking asphalt.');
                expect(getSceneryAsphaltModel(kind, variant)).toBe(model);
                const original = getSceneryModel(kind, variant);
                for (const level of [
                    0, 1, 2,
                ] as const satisfies readonly DetailLevel[]) {
                    const geometry = model.levels[level];
                    const positions = geometry.getAttribute('position');
                    expect(positions.count).toBeGreaterThan(0);
                    expect(geometry.getAttribute('uv').count).toBe(
                        positions.count,
                    );
                    expect(geometry.boundingSphere).toEqual(
                        original.levels[level].boundingSphere,
                    );
                    if (kind !== 'parking-entrance') {
                        for (
                            let index = 0;
                            index < positions.count;
                            index += 1
                        ) {
                            expect(positions.getY(index)).toBeLessThan(0.04);
                        }
                    }
                }
            }
        },
    );

    it('does not add asphalt to unrelated scenery', () => {
        expect(getSceneryAsphaltModel('cottage', 0)).toBeNull();
    });
});
