import {
    Box3,
    InstancedBufferGeometry,
    InstancedMesh,
    Mesh,
    Texture,
    Vector3,
    type Material,
    type Object3D,
    type PerspectiveCamera,
} from 'three';
import { TEXT_PLACEHOLDER_NAME } from '#/scene/text/textPlaceholder';

/** Space around a model on the screen. */
const FRAME_MARGIN: number = 1.12;
const UP: Vector3 = new Vector3(0, 1, 0);

/** Contains a camera position and the point that it looks at. */
export interface CameraFrame {
    readonly distance: number;
    readonly position: Vector3;
    readonly target: Vector3;
}

/**
 * Counts the triangles that one model draws.
 *
 * Shadows are not a part of the model. Batches for shadows have no instances
 * outside the shadow pass, and contact shadows are left out by their name.
 */
export function countTriangles(root: Object3D): number {
    let count: number = 0;
    forEachVisibleMesh(root, (mesh) => {
        if (mesh.name.endsWith('contact-shadow')) return;

        const { geometry } = mesh;
        const vertexCount: number =
            geometry.index?.count ??
            geometry.getAttribute('position')?.count ??
            0;
        count += Math.floor(vertexCount / 3) * getInstanceCount(mesh);
    });

    return count;
}

/** Returns the bounds of the visible parts, also of moved instances. */
export function getVisibleBounds(root: Object3D): Box3 {
    const bounds: Box3 = new Box3();
    const part: Box3 = new Box3();
    root.updateWorldMatrix(true, true);
    forEachVisibleMesh(root, (mesh) => {
        if (getInstanceCount(mesh) === 0) return;

        if (mesh instanceof InstancedMesh) {
            mesh.computeBoundingBox();
            if (mesh.boundingBox !== null) part.copy(mesh.boundingBox);
        } else {
            if (mesh.geometry.boundingBox === null) {
                mesh.geometry.computeBoundingBox();
            }
            part.copy(mesh.geometry.boundingBox ?? new Box3());
        }
        if (!part.isEmpty()) bounds.union(part.applyMatrix4(mesh.matrixWorld));
    });

    return bounds;
}

/** Places a camera so that a box just fits into its view. */
export function frameBounds(
    bounds: Box3,
    direction: Vector3,
    { aspect, fov }: Pick<PerspectiveCamera, 'aspect' | 'fov'>,
): CameraFrame {
    const target: Vector3 = bounds.getCenter(new Vector3());
    const backward: Vector3 = direction.clone().normalize();
    const right: Vector3 = new Vector3().crossVectors(UP, backward).normalize();
    const up: Vector3 = new Vector3().crossVectors(backward, right);
    const vertical: number = Math.tan((fov * Math.PI) / 360);
    const horizontal: number = vertical * aspect;
    let distance: number = 0;
    for (const x of [bounds.min.x, bounds.max.x]) {
        for (const y of [bounds.min.y, bounds.max.y]) {
            for (const z of [bounds.min.z, bounds.max.z]) {
                const corner: Vector3 = new Vector3(x, y, z).sub(target);
                distance = Math.max(
                    distance,
                    corner.dot(backward) +
                        Math.max(
                            Math.abs(corner.dot(right)) / horizontal,
                            Math.abs(corner.dot(up)) / vertical,
                        ) *
                            FRAME_MARGIN,
                );
            }
        }
    }

    return {
        distance,
        position: target.clone().addScaledVector(backward, distance),
        target,
    };
}

/**
 * Returns whether a model dissolves from one detail level into another.
 *
 * Its bounds and its triangles are not reliable during that time.
 */
export function isModelFading(root: Object3D): boolean {
    let isFading: boolean = false;
    forEachVisibleMesh(root, (mesh) => {
        isFading ||= mesh.name.endsWith('-fade');
    });

    return isFading;
}

/** Returns whether all textures and texts of a model have been loaded. */
export function isModelLoaded(root: Object3D): boolean {
    if (root.getObjectByName(TEXT_PLACEHOLDER_NAME) !== undefined) return false;

    let isLoaded: boolean = true;
    forEachVisibleMesh(root, (mesh) => {
        if (isTextMesh(mesh)) {
            isLoaded &&= mesh.textRenderInfo !== null;
        }
        for (const material of getMaterials(mesh)) {
            for (const value of Object.values(material)) {
                if (value instanceof Texture)
                    isLoaded &&= isTextureLoaded(value);
            }
        }
    });

    return isLoaded;
}

/** A text of the `troika-three-text` package, which `drei` uses. */
interface TextMesh extends Mesh {
    readonly textRenderInfo: object | null;
}

export function isTextMesh(mesh: Mesh): mesh is TextMesh {
    return 'textRenderInfo' in mesh;
}

export function getMaterials({ material }: Mesh): readonly Material[] {
    return Array.isArray(material) ? material : [material];
}

export function forEachVisibleMesh(
    root: Object3D,
    visit: (mesh: Mesh) => void,
): void {
    root.traverseVisible((object) => {
        if (object instanceof Mesh) visit(object);
    });
}

function getInstanceCount(mesh: Mesh): number {
    if (mesh instanceof InstancedMesh) return mesh.count;
    const { geometry } = mesh;

    return geometry instanceof InstancedBufferGeometry &&
        Number.isFinite(geometry.instanceCount)
        ? geometry.instanceCount
        : 1;
}

function isTextureLoaded({ image }: Texture): boolean {
    if (image === null || image === undefined) return false;

    return !(image instanceof HTMLImageElement) || image.complete;
}
