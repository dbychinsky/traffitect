import type { Color, Material, Mesh, Object3D } from 'three';
import {
    forEachVisibleMesh,
    isTextMesh,
} from '#/assetGallery/stage/modelInspection';

type WireframeMaterial = Material & { color?: Color; wireframe?: boolean };

/** Draws models as wireframes without changing their shared materials. */
export interface WireframeMaterials {
    readonly dispose: () => void;
    /** Replaces the materials of a model only while `render` runs. */
    readonly render: (root: Object3D, render: () => void) => void;
}

/** Creates a cache with one wireframe copy for each material. */
export function createWireframeMaterials(): WireframeMaterials {
    const copies: Map<Material, WireframeMaterial> = new Map();

    function getCopy(material: WireframeMaterial): Material {
        let copy: WireframeMaterial | undefined = copies.get(material);
        if (copy === undefined) {
            copy = material.clone();
            copy.wireframe = true;
            // A clone does not contain the changed shader of a vehicle.
            copy.onBeforeCompile = material.onBeforeCompile;
            copy.customProgramCacheKey = material.customProgramCacheKey;
            copies.set(material, copy);
        }
        // The lamps of a traffic light change their colour later.
        if (material.color !== undefined) copy.color?.copy(material.color);

        return copy;
    }

    return {
        dispose: () => {
            copies.forEach((copy) => copy.dispose());
            copies.clear();
        },
        render: (root, render) => {
            const originals: Map<Mesh, Mesh['material']> = new Map();
            forEachVisibleMesh(root, (mesh) => {
                // Letters are drawn by their shader and have no real edges.
                if (isTextMesh(mesh)) return;

                originals.set(mesh, mesh.material);
                mesh.material = Array.isArray(mesh.material)
                    ? mesh.material.map(getCopy)
                    : getCopy(mesh.material);
            });
            try {
                render();
            } finally {
                originals.forEach((material, mesh) => {
                    mesh.material = material;
                });
            }
        },
    };
}
