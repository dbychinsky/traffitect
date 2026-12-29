import {
    Matrix4,
    MeshBasicMaterial,
    PerspectiveCamera,
    type InstancedMesh,
} from 'three';
import { describe, expect, it } from 'vitest';
import {
    createLodInstances,
    type LodInstances,
    type LodObject,
} from '#/scene/lod/lodInstances';
import { createLodModel, type LodModel } from '#/scene/lod/lodModel';
import {
    assembleModel,
    block,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';

const VIEWPORT_HEIGHT: number = 900;
const LEVEL_DISTANCES: readonly number[] = [15, 50, 90];

describe('createLodModel', () => {
    it('leaves out small parts and restores the full detail afterwards', () => {
        const model: LodModel = createHouse('house');
        const counts: readonly number[] = [0, 1, 2].map(
            (level) => (model.levels[level as 0 | 1 | 2].index?.count ?? 0) / 3,
        );

        // The pole is too thin for level 1, and the box has no soft edges.
        expect(counts[0]).toBeGreaterThan(60);
        expect(counts.slice(1)).toEqual([12, 12]);
        expect(getModelDetail()).toBe(0);
    });
});

describe('createLodInstances', () => {
    it('draws an object at exactly one level for its size', () => {
        LEVEL_DISTANCES.forEach((distance, level) => {
            const instances = create([place(createHouse('house'), 0, 0)]);
            instances.update(createCamera(distance), VIEWPORT_HEIGHT);

            expect(instances.getLevel(0)).toBe(level);
            expect(getVisibleNames(instances)).toEqual([
                `house-${level}`,
                'house-shadow',
            ]);
        });
    });

    it('does not change anything while the camera stands still', () => {
        const instances = create([place(createHouse('house'), 0, 0)]);
        const camera: PerspectiveCamera = createCamera(20);

        expect(instances.update(camera, VIEWPORT_HEIGHT)).toBe(true);
        const version: number = getMesh(instances, 'house-0').instanceMatrix
            .version;

        expect(instances.update(camera, VIEWPORT_HEIGHT)).toBe(false);

        // The same objects need no new upload after a small movement either.
        camera.position.x += 0.1;
        expect(instances.update(camera, VIEWPORT_HEIGHT)).toBe(true);
        expect(getMesh(instances, 'house-0').instanceMatrix.version).toBe(
            version,
        );
    });

    it('leaves out objects outside the view but keeps their shadows', () => {
        const house: LodModel = createHouse('house');
        const instances = create([
            place(house, 0, 0),
            place(house, 0, 13),
            place(house, 500, 0),
        ]);
        instances.update(createCamera(15), VIEWPORT_HEIGHT);

        expect(getMesh(instances, 'house-0').count).toBe(1);
        expect(getShadowCount(instances, 'house-shadow')).toBe(2);
    });

    it('draws casters only in the shadow pass', () => {
        const instances = create([place(createHouse('house'), 0, 0)]);
        instances.update(createCamera(15), VIEWPORT_HEIGHT);

        const shadow: InstancedMesh = getMesh(instances, 'house-shadow');
        expect(shadow.castShadow).toBe(true);
        expect(shadow.count).toBe(0);
        expect(getMesh(instances, 'house-0').castShadow).toBe(false);
    });

    it('shares one shadow mesh between variants of the same shape', () => {
        const instances = create([
            place(createHouse('red', 'house'), 0, 0),
            place(createHouse('blue', 'house'), 2, 0),
        ]);
        instances.update(createCamera(15), VIEWPORT_HEIGHT);

        expect(getVisibleNames(instances)).toEqual([
            'blue-0',
            'house-shadow',
            'red-0',
        ]);
        expect(getShadowCount(instances, 'house-shadow')).toBe(2);
    });

    it('gives variants of one model their own shadows', () => {
        const post: LodModel = createHouse('post', 'round');
        const instances = create([
            place(post, 0, 0),
            place(createHouse('post', 'square'), 2, 0),
            place(createHouse('post', 'square'), 4, 0),
        ]);
        instances.update(createCamera(15), VIEWPORT_HEIGHT);

        expect(getMesh(instances, 'post-0').count).toBe(3);
        expect(getShadowCount(instances, 'round-shadow')).toBe(1);
        expect(getShadowCount(instances, 'square-shadow')).toBe(2);
    });

    it('hides tiny objects, and their shadows even earlier', () => {
        const tiny: LodModel = createLodModel('tiny', () =>
            assembleModel([block('#ffffff', [0.2, 0.2, 0.2], [0, 0, 0])]),
        );
        const instances = create([place(tiny, 0, 0)]);

        instances.update(createCamera(15), VIEWPORT_HEIGHT);
        expect(getVisibleNames(instances)).toEqual(['tiny-0', 'tiny-shadow']);
        instances.update(createCamera(85), VIEWPORT_HEIGHT);
        expect(getVisibleNames(instances)).toEqual(['tiny-2']);
        instances.update(createCamera(300), VIEWPORT_HEIGHT);
        expect(getVisibleNames(instances)).toEqual([]);
    });

    it('enlarges distant objects up to a limit when asked to', () => {
        const instances: LodInstances = createLodInstances(
            [place(createHouse('sign'), 3, 0)],
            {
                magnification: { maximum: 2, pixelsPerUnit: 40 },
                material: new MeshBasicMaterial(),
                name: 'signs',
            },
        );
        const getScale = (distance: number, name: string): number => {
            instances.update(createCamera(distance), VIEWPORT_HEIGHT);
            const matrix: Matrix4 = new Matrix4();
            getMesh(instances, name).getMatrixAt(0, matrix);
            expect(matrix.elements[12]).toBe(3);

            return matrix.getMaxScaleOnAxis();
        };

        expect(getScale(15, 'sign-0')).toBeCloseTo(1);
        expect(getScale(90, 'sign-2')).toBeCloseTo(2);
    });
});

function create(objects: readonly LodObject[]): LodInstances {
    return createLodInstances(objects, {
        material: new MeshBasicMaterial(),
        name: 'test',
    });
}

function createHouse(key: string, shadowKey: string = key): LodModel {
    return createLodModel(
        key,
        () =>
            assembleModel([
                block('#ffffff', [1, 1, 1], [0, 0.5, 0]),
                cylinder('#ffffff', 0.01, 1, [0, 0.5, 0.6], 8, 'y'),
            ]),
        { shadowKey },
    );
}

function place(model: LodModel, x: number, z: number): LodObject {
    return { matrix: new Matrix4().makeTranslation(x, 0, z), model };
}

/** Creates a camera that looks at the origin at an angle of 45 degrees. */
function createCamera(distance: number): PerspectiveCamera {
    const camera: PerspectiveCamera = new PerspectiveCamera(45, 1.6, 0.1, 400);
    camera.position.set(0, distance, distance).multiplyScalar(Math.SQRT1_2);
    camera.lookAt(0, 0, 0);

    return camera;
}

function getMesh({ group }: LodInstances, name: string): InstancedMesh {
    const mesh = group.children.find(
        (child) => child.name === name && child.visible,
    );
    if (mesh === undefined) throw new Error(`Expected a visible ${name}.`);

    return mesh as InstancedMesh;
}

function getVisibleNames({ group }: LodInstances): readonly string[] {
    return group.children
        .filter((child) => child.visible)
        .map((child) => child.name)
        .sort();
}

/** Returns the number of instances that the shadow pass would draw. */
function getShadowCount(instances: LodInstances, name: string): number {
    const mesh: InstancedMesh = getMesh(instances, name);
    // The callback does not use its arguments.
    (mesh.onBeforeShadow as () => void)();
    const { count } = mesh;
    (mesh.onAfterShadow as () => void)();

    return count;
}
