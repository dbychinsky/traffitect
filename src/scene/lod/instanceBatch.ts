import {
    DynamicDrawUsage,
    InstancedMesh,
    MeshBasicMaterial,
    type BufferGeometry,
    type Color,
    type Material,
    type Matrix4,
} from 'three';

/** Marks an instance whose position changes in every frame. */
const MOVING: number = -1;

/** The colour does not matter, because the mesh appears only in shadows. */
const shadowMaterial: MeshBasicMaterial = new MeshBasicMaterial();

/**
 * Collects the instances of one geometry for the current frame.
 *
 * One batch is at most one draw call in a pass. Call `reset`, then `add` for
 * each instance, and `commit` at the end.
 */
export interface InstanceBatch {
    /**
     * Adds an instance. An `id` identifies an object that never moves, so
     * nothing is uploaded while the batch keeps the same objects.
     */
    readonly add: (matrix: Matrix4, paint?: Color, id?: number) => void;
    readonly commit: () => void;
    readonly dispose: () => void;
    /** Returns the number of instances that the batch draws. */
    readonly getCount: () => number;
    readonly mesh: InstancedMesh;
    readonly reset: () => void;
}

/** Describes how a batch takes part in the lighting. */
export interface InstanceBatchOptions {
    readonly name?: string;
    readonly receiveShadow?: boolean;
}

/** Creates a batch that is visible but casts no shadow. */
export function createInstanceBatch(
    geometry: BufferGeometry,
    material: Material,
    capacity: number,
    { name = '', receiveShadow = false }: InstanceBatchOptions = {},
): InstanceBatch {
    const mesh: InstancedMesh = new InstancedMesh(
        geometry,
        material,
        Math.max(capacity, 1),
    );
    const ids: Int32Array = new Int32Array(Math.max(capacity, 1)).fill(MOVING);
    let count: number = 0;
    let isChanged: boolean = false;
    mesh.name = name;
    mesh.count = 0;
    mesh.visible = false;
    mesh.receiveShadow = receiveShadow;
    // Each instance is tested on its own.
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // Models must not block road construction pointer input.
    mesh.raycast = (): void => undefined;

    return {
        add: (matrix, paint, id = MOVING) => {
            if (id === MOVING || ids[count] !== id) {
                mesh.setMatrixAt(count, matrix);
                if (paint !== undefined) mesh.setColorAt(count, paint);
                ids[count] = id;
                isChanged = true;
            }
            count += 1;
        },
        commit: () => {
            mesh.count = count;
            mesh.visible = count > 0;
            if (!isChanged) return;

            for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
                if (attribute === null) continue;
                // The renderer clears the ranges after an upload.
                attribute.addUpdateRange(0, count * attribute.itemSize);
                attribute.needsUpdate = true;
            }
            isChanged = false;
        },
        dispose: () => void mesh.dispose(),
        getCount: () => count,
        mesh,
        reset: () => {
            count = 0;
        },
    };
}

/**
 * Creates a batch that exists only in the shadow map.
 *
 * Visible objects cast no shadows themselves. A separate batch can use simpler
 * geometry, contain objects outside the view, and leave out tiny ones.
 */
export function createShadowBatch(
    geometry: BufferGeometry,
    capacity: number,
    name: string = '',
): InstanceBatch {
    const batch: InstanceBatch = createInstanceBatch(
        geometry,
        shadowMaterial,
        capacity,
        { name },
    );
    const { mesh } = batch;
    mesh.castShadow = true;
    // Without instances, three.js issues no draw call in the visible pass.
    mesh.onBeforeShadow = () => {
        mesh.count = batch.getCount();
    };
    mesh.onAfterShadow = () => {
        mesh.count = 0;
    };

    return {
        ...batch,
        commit: () => {
            batch.commit();
            mesh.count = 0;
        },
    };
}
