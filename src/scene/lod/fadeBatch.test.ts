import { BoxGeometry, Matrix4, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import {
    createFadeBatch,
    createFadeMaterial,
    type FadeBatch,
} from '#/scene/lod/fadeBatch';

describe('createFadeBatch', () => {
    it('stores complementary shares for both directions', () => {
        const batch: FadeBatch = create(new BoxGeometry());
        batch.reset();
        batch.add(new Matrix4(), 0.25, 'in');
        batch.add(new Matrix4(), 0.25, 'out');
        batch.commit();

        const shares = batch.mesh.geometry.getAttribute('detailFade');
        expect([shares.getX(0), shares.getX(1)]).toEqual([0.25, -1.75]);
        expect(batch.mesh.count).toBe(2);
    });

    it('releases only its own data and keeps the shared model', () => {
        const model: BoxGeometry = new BoxGeometry();
        const batch: FadeBatch = create(model);
        const { geometry } = batch.mesh;
        expect(geometry.getAttribute('position')).toBe(
            model.getAttribute('position'),
        );
        let released: readonly string[] = [];
        let releasedIndex: unknown = undefined;
        geometry.addEventListener('dispose', () => {
            released = Object.keys(geometry.attributes);
            releasedIndex = geometry.index;
        });

        batch.dispose();

        expect(released).toEqual(['detailFade']);
        expect(releasedIndex).toBeNull();
        // The batch still works after React StrictMode has disposed it once.
        expect(geometry.index).toBe(model.index);
        expect(geometry.getAttribute('position')).toBe(
            model.getAttribute('position'),
        );
    });
});

function create(geometry: BoxGeometry): FadeBatch {
    return createFadeBatch(
        geometry,
        createFadeMaterial(new MeshBasicMaterial()),
        2,
    );
}
