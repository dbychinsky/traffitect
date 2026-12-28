import type { BufferGeometry } from 'three';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import { buildAtDetail } from '#/scene/models/modelParts';

/** Contains the simplified geometries that only cast shadows. */
export interface LodShadowModel {
    /** Shadow for a minimal object. */
    readonly far: BufferGeometry;
    /** Models with the same shape and other colours share one key. */
    readonly key: string;
    /** Shadow for an object at levels 0 and 1. */
    readonly near: BufferGeometry;
}

/** Contains one model with all of its detail levels. */
export interface LodModel {
    readonly key: string;
    readonly levels: Readonly<Record<DetailLevel, BufferGeometry>>;
    /** Is null for a flat model without a visible shadow. */
    readonly shadow: LodShadowModel | null;
}

/** Describes the shadow of a new model. */
export interface LodModelOptions {
    readonly castsShadow?: boolean;
    readonly shadowKey?: string;
}

/**
 * Builds all detail levels of a model from the same parts.
 *
 * `build` runs once for each level. The part functions in `modelParts` leave
 * out or simplify the parts that are too small for the level.
 */
export function createLodModel(
    key: string,
    build: () => BufferGeometry,
    { castsShadow = true, shadowKey = key }: LodModelOptions = {},
): LodModel {
    const levels: LodModel['levels'] = {
        0: buildAtDetail(0, build),
        1: buildAtDetail(1, build),
        2: buildAtDetail(2, build),
    };

    return {
        key,
        levels,
        shadow: castsShadow
            ? { far: levels[2], key: shadowKey, near: levels[1] }
            : null,
    };
}
