import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createFireStationSite } from '#/scene/scenery/fireStationSiteGeometry';

describe('fire station rear yard', () => {
    it('places a low water tank clear of the helipad marking', () => {
        const geometry = createFireStationSite();
        const material = new MeshBasicMaterial({ side: DoubleSide });
        const mesh = new Mesh(geometry, material);
        const heightAt = (x: number, z: number): number =>
            new Raycaster(
                new Vector3(x, 2, z),
                new Vector3(0, -1, 0),
            ).intersectObject(mesh)[0]?.point.y ?? 0;

        expect(heightAt(2.5, 6.4)).toBeCloseTo(0.72, 2);
        expect(heightAt(2.02, 6.4)).toBeCloseTo(0.38, 2);
        expect(heightAt(3.05, 6.4)).toBeLessThan(0.08);
        expect(heightAt(-1.25, 5.95)).toBeLessThan(0.08);
        geometry.dispose();
        material.dispose();
    });
});
