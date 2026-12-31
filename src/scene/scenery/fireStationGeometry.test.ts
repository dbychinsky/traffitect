import {
    Color,
    DoubleSide,
    Mesh,
    MeshBasicMaterial,
    Raycaster,
    Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { createFireStation } from '#/scene/scenery/fireStationGeometry';
import { FIRE_STATION_GATES_X } from '#/scenery/fireStationLayout';
import { sceneColors } from '#/shared/theme/colors';

describe('fire station roof', () => {
    it.each(FIRE_STATION_GATES_X)(
        'keeps bay %s open from front to back',
        (x) => {
            const geometry = createFireStation();
            const material = new MeshBasicMaterial({ side: DoubleSide });
            const mesh = new Mesh(geometry, material);
            const hits = new Raycaster(
                new Vector3(x, 0.4, -3),
                new Vector3(0, 0, 1),
            ).intersectObject(mesh);
            expect(hits).toHaveLength(0);
            geometry.dispose();
            material.dispose();
        },
    );
    it.each([-1.2, 1.2])(
        'keeps the front trim in front of the roof face at x=%s',
        (x) => {
            const geometry = createFireStation();
            const material = new MeshBasicMaterial({ side: DoubleSide });
            const mesh = new Mesh(geometry, material);
            const y: number = 1.65 - (0.7 / 2.65) * Math.abs(x) + 0.03;
            const hits = new Raycaster(
                new Vector3(x, y, -3),
                new Vector3(0, 0, 1),
            ).intersectObject(mesh);
            const colors = geometry.getAttribute('color');
            const isColor = (index: number, value: string): boolean => {
                const color = new Color(value);
                return (
                    Math.abs(colors.getX(index) - color.r) < 0.001 &&
                    Math.abs(colors.getY(index) - color.g) < 0.001 &&
                    Math.abs(colors.getZ(index) - color.b) < 0.001
                );
            };
            const roof = hits.find(
                ({ face }) =>
                    face && isColor(face.a, sceneColors.fireStationRoof),
            );
            const trim = hits.find(
                ({ face }) => face && isColor(face.a, sceneColors.sceneryTrim),
            );
            expect(roof).toBeDefined();
            expect(trim).toBeDefined();
            if (roof === undefined || trim === undefined) {
                throw new Error('Expected the roof and the trim.');
            }
            expect(roof.point.z - trim.point.z).toBeGreaterThan(0.02);
            geometry.dispose();
            material.dispose();
        },
    );
    it.each([-2.2, -1, 1, 2.2])(
        'keeps the roof clear of the gable at x=%s',
        (x) => {
            const geometry = createFireStation();
            const material = new MeshBasicMaterial({ side: DoubleSide });
            const mesh = new Mesh(geometry, material);
            const ray = new Raycaster(
                new Vector3(x, 3, 0.65),
                new Vector3(0, -1, 0),
            );
            const colors = geometry.getAttribute('color');
            const roofColor = new Color(sceneColors.fireStationRoof);
            const brickColor = new Color(sceneColors.sceneryBrick);
            const hits = ray
                .intersectObject(mesh)
                .filter(({ face }) => face !== null);
            const hasColor = (index: number, color: Color): boolean =>
                Math.abs(colors.getX(index) - color.r) < 0.001 &&
                Math.abs(colors.getY(index) - color.g) < 0.001 &&
                Math.abs(colors.getZ(index) - color.b) < 0.001;
            const roofHits = hits.filter(
                ({ face }) => face && hasColor(face.a, roofColor),
            );
            const brickHits = hits.filter(
                ({ face }) => face && hasColor(face.a, brickColor),
            );
            expect(roofHits.length).toBeGreaterThanOrEqual(2);
            expect(brickHits.length).toBeGreaterThan(0);
            const roofBottom: number = Math.min(
                ...roofHits.map(({ point }) => point.y),
            );
            const gableTop: number = Math.max(
                ...brickHits.map(({ point }) => point.y),
            );
            expect(roofBottom - gableTop).toBeGreaterThan(0.01);
            geometry.dispose();
            material.dispose();
        },
    );
});
