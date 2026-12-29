import {
    BufferGeometry,
    DynamicDrawUsage,
    InstancedBufferAttribute,
    type Color,
    type Material,
    type Matrix4,
} from 'three';
import {
    createInstanceBatch,
    type InstanceBatch,
    type InstanceBatchOptions,
} from '#/scene/lod/instanceBatch';

/** Marks an instance that disappears. Its share is stored below zero. */
const OUTGOING_OFFSET: number = -2;

/**
 * Collects instances that are appearing or disappearing in the current frame.
 */
export interface FadeBatch extends Omit<InstanceBatch, 'add'> {
    /** Adds an instance for a transition of which a share is complete. */
    readonly add: (
        matrix: Matrix4,
        progress: number,
        direction: 'in' | 'out',
        paint?: Color,
    ) => void;
}

/**
 * Creates a variant of a material for dissolving instances.
 *
 * Every pixel shows either the old or the new model, chosen by a fine pattern.
 * Both models together therefore always cover the whole object, and nothing has
 * to be transparent or sorted.
 */
export function createFadeMaterial(material: Material): Material {
    const fading: Material = material.clone();
    fading.customProgramCacheKey = () =>
        `${material.customProgramCacheKey()}-fade`;
    fading.onBeforeCompile = (shader, renderer) => {
        material.onBeforeCompile(shader, renderer);
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                `#include <common>
                attribute float detailFade;
                varying float vDetailFade;`,
            )
            .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                vDetailFade = detailFade;`,
            );
        shader.fragmentShader = shader.fragmentShader.replace(
            'void main() {',
            `varying float vDetailFade;
            void main() {
                float fadePattern = fract( 52.9829189 * fract( dot(
                    floor( gl_FragCoord.xy ),
                    vec2( 0.06711056, 0.00583715 )
                ) ) );
                if ( vDetailFade < 0.0
                    ? fadePattern < vDetailFade + ${(-OUTGOING_OFFSET).toFixed(1)}
                    : fadePattern >= vDetailFade
                ) discard;`,
        );
    };

    return fading;
}

/** Creates a batch for a material from `createFadeMaterial`. */
export function createFadeBatch(
    geometry: BufferGeometry,
    material: Material,
    capacity: number,
    options: InstanceBatchOptions = {},
): FadeBatch {
    const fades: InstancedBufferAttribute = new InstancedBufferAttribute(
        new Float32Array(Math.max(capacity, 1)),
        1,
    );
    fades.setUsage(DynamicDrawUsage);
    const shared: BufferGeometry = shareVertices(
        geometry,
        new BufferGeometry(),
    );
    const batch: InstanceBatch = createInstanceBatch(
        shared.setAttribute('detailFade', fades),
        material,
        capacity,
        options,
    );

    return {
        ...batch,
        add: (matrix, progress, direction, paint) => {
            fades.setX(
                batch.getCount(),
                direction === 'in' ? progress : progress + OUTGOING_OFFSET,
            );
            batch.add(matrix, paint);
        },
        commit: () => {
            batch.commit();
            if (batch.getCount() === 0) return;

            fades.addUpdateRange(0, batch.getCount());
            fades.needsUpdate = true;
        },
        dispose: () => {
            batch.dispose();
            // The model still needs its vertices. Only the shares are released.
            shared.setIndex(null);
            for (const name of Object.keys(geometry.attributes)) {
                shared.deleteAttribute(name);
            }
            shared.dispose();
            // React StrictMode uses a batch again after it was disposed.
            shareVertices(geometry, shared);
        },
    };
}

/** Gives both geometries the same vertices, so they stay in memory only once. */
function shareVertices(
    source: BufferGeometry,
    target: BufferGeometry,
): BufferGeometry {
    target.setIndex(source.index);
    for (const [name, attribute] of Object.entries(source.attributes)) {
        target.setAttribute(name, attribute);
    }

    return target;
}
