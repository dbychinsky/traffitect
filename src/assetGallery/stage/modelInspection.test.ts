import {
    BoxGeometry,
    Group,
    InstancedMesh,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    PerspectiveCamera,
    Vector3,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
    countTriangles,
    frameBounds,
    getVisibleBounds,
    isModelFading,
    isModelLoaded,
} from '#/assetGallery/stage/modelInspection';
import { createWireframeMaterials } from '#/assetGallery/stage/wireframeMaterials';
import { TEXT_PLACEHOLDER_NAME } from '#/scene/text/textPlaceholder';

const TRIANGLES_PER_BOX: number = 12;

function createInstances(positions: readonly number[]): InstancedMesh {
    const mesh = new InstancedMesh(
        new BoxGeometry(),
        new MeshBasicMaterial(),
        4,
    );
    mesh.count = positions.length;
    positions.forEach((x, index) =>
        mesh.setMatrixAt(index, new Matrix4().makeTranslation(x, 0, 0)),
    );

    return mesh;
}

describe('model inspection', () => {
    it('counts instances, but no hidden parts and no contact shadows', () => {
        const hidden = new Mesh(new BoxGeometry());
        hidden.visible = false;
        const shadow = new Mesh(new BoxGeometry());
        shadow.name = 'sedan-contact-shadow';
        const root = new Group().add(
            new Mesh(new BoxGeometry()),
            createInstances([0, 1]),
            createInstances([]),
            hidden,
            shadow,
        );

        expect(countTriangles(root)).toBe(3 * TRIANGLES_PER_BOX);
    });

    it('includes moved instances in the bounds', () => {
        const root = new Group().add(createInstances([0, 5]));

        expect(getVisibleBounds(root).max.x).toBeCloseTo(5.5);
    });

    it('recognizes a visible dissolve transition', () => {
        const fading = new Mesh(new BoxGeometry());
        fading.name = 'model-0-fade';
        const root = new Group().add(fading);
        expect(isModelFading(root)).toBe(true);

        fading.visible = false;
        expect(isModelFading(root)).toBe(false);
    });

    it.each([0.5, 1, 2])('fits a box into a view of aspect %s', (aspect) => {
        const bounds = getVisibleBounds(
            new Group().add(new Mesh(new BoxGeometry(4, 1, 2))),
        );
        const camera = new PerspectiveCamera(45, aspect, 0.1, 100);
        const { position, target } = frameBounds(
            bounds,
            new Vector3(1, 0.75, 1),
            camera,
        );
        camera.position.copy(position);
        camera.lookAt(target);
        camera.updateMatrixWorld();
        const reach = [bounds.min.x, bounds.max.x].flatMap((x) =>
            [bounds.min.y, bounds.max.y].flatMap((y) =>
                [bounds.min.z, bounds.max.z].map((z) => {
                    const corner = new Vector3(x, y, z).project(camera);

                    return Math.max(Math.abs(corner.x), Math.abs(corner.y));
                }),
            ),
        );

        expect(Math.max(...reach)).toBeLessThan(1);
        expect(Math.max(...reach)).toBeGreaterThan(0.75);
    });

    it('waits for a text whose font is still loading', () => {
        const root = new Group().add(new Mesh(new BoxGeometry()));
        const placeholder = new Group();
        placeholder.name = TEXT_PLACEHOLDER_NAME;
        root.add(new Group().add(placeholder));

        expect(isModelLoaded(root)).toBe(false);
        placeholder.removeFromParent();
        expect(isModelLoaded(root)).toBe(true);
    });
});

describe('wireframe materials', () => {
    it('leaves the shared material unchanged', () => {
        const material = new MeshBasicMaterial();
        const mesh = new Mesh(new BoxGeometry(), material);
        const wireframes = createWireframeMaterials();
        const render = vi.fn(() => {
            expect(mesh.material).not.toBe(material);
            expect(mesh.material.wireframe).toBe(true);
        });

        wireframes.render(new Group().add(mesh), render);

        expect(render).toHaveBeenCalledOnce();
        expect(mesh.material).toBe(material);
        expect(material.wireframe).toBe(false);
    });

    it('restores the materials after a failed render', () => {
        const material = new MeshBasicMaterial();
        const mesh = new Mesh(new BoxGeometry(), material);

        expect(() =>
            createWireframeMaterials().render(new Group().add(mesh), () => {
                throw new Error('lost context');
            }),
        ).toThrow('lost context');
        expect(mesh.material).toBe(material);
    });
});
