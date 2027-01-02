import { BufferGeometry, Float32BufferAttribute } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/*
 * A model can contain plants among its other parts. The name of a part tells
 * that it has the material of plants, and whether it is visible, casts a shadow,
 * or both.
 */

/** Leaves. Their cut-out cards would cost too much in a shadow map. */
export const LEAF_PART: string = 'plant-leaves';
/** A simple closed shape that only casts the shadow of the leaves. */
export const LEAF_SHADOW_PART: string = 'plant-leaf-shadow';
/** Wood that is visible and casts a shadow. */
export const WOOD_PART: string = 'plant-wood';

/**
 * Distance of a vertex from the middle of its card, across the view. Parts
 * without this attribute have a fixed shape.
 */
export const SPREAD_ATTRIBUTE: string = 'spread';

let collectedParts: BufferGeometry[] | null = null;

/** Builds a model and returns the plants that its assembly left out. */
export function collectPlantParts<Model>(build: () => Model): {
    readonly model: Model;
    readonly plants: readonly BufferGeometry[];
} {
    const previous = collectedParts;
    const plants: BufferGeometry[] = [];
    collectedParts = plants;
    try {
        return { model: build(), plants };
    } finally {
        collectedParts = previous;
    }
}

/** Hands plants over to `collectPlantParts` and returns all other parts. */
export function separatePlantParts(
    parts: readonly BufferGeometry[],
): readonly BufferGeometry[] {
    const plants = parts.filter(isPlantPart);
    if (collectedParts === null) plants.forEach((part) => part.dispose());
    else collectedParts.push(...plants);

    return parts.filter((part) => !isPlantPart(part));
}

/** Merges everything that is visible into one geometry for `plantMaterial`. */
export function mergeVisiblePlants(
    parts: readonly BufferGeometry[],
): BufferGeometry {
    const visible = parts.filter(({ name }) => name !== LEAF_SHADOW_PART);
    for (const part of visible) {
        if (part.hasAttribute(SPREAD_ATTRIBUTE)) continue;
        const { count } = part.getAttribute('position');
        part.setAttribute(
            SPREAD_ATTRIBUTE,
            new Float32BufferAttribute(new Float32Array(count * 2), 2),
        );
    }

    return merge(visible);
}

/** Merges the simple shapes that cast the shadows. */
export function mergePlantShadows(
    parts: readonly BufferGeometry[],
): BufferGeometry {
    return merge(parts.filter(({ name }) => name !== LEAF_PART).map(copyShape));
}

function merge(parts: readonly BufferGeometry[]): BufferGeometry {
    const geometry: BufferGeometry = mergeGeometries([...parts]);
    geometry.computeBoundingSphere();

    return geometry;
}

function isPlantPart({ name }: BufferGeometry): boolean {
    return [LEAF_PART, LEAF_SHADOW_PART, WOOD_PART].includes(name);
}

/** Keeps only what a shadow needs. */
function copyShape(part: BufferGeometry): BufferGeometry {
    return new BufferGeometry()
        .setAttribute(
            'position',
            new Float32BufferAttribute(part.getAttribute('position').array, 3),
        )
        .setIndex(part.index?.clone() ?? null);
}
