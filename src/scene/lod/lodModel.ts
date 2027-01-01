import type { BufferGeometry } from 'three';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import { buildAtDetail } from '#/scene/models/modelParts';
import {
    collectPlantParts,
    mergePlantShadows,
    mergeVisiblePlants,
} from '#/scene/models/plantParts';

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
    /** Plants on the site of a building, for `plantMaterial`. */
    readonly plants?: LodModel;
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
    const built = forEachLevel((level) =>
        collectPlantParts(() => buildAtDetail(level, build)),
    );
    const levels: LodModel['levels'] = forEachLevel(
        (level) => built[level].model,
    );

    return {
        key,
        levels,
        ...(built[0].plants.length > 0
            ? {
                  plants: createPlantModel(
                      `${key}-plants`,
                      (level) => built[level].plants,
                  ),
              }
            : {}),
        shadow: castsShadow
            ? { far: levels[2], key: shadowKey, near: levels[1] }
            : null,
    };
}

/** Builds all detail levels of a model that consists only of plants. */
export function createPlantModel(
    key: string,
    getParts: (level: DetailLevel) => readonly BufferGeometry[],
): LodModel {
    const parts = forEachLevel(getParts);

    return {
        key,
        levels: forEachLevel((level) => mergeVisiblePlants(parts[level])),
        shadow: {
            far: mergePlantShadows(parts[2]),
            key,
            near: mergePlantShadows(parts[1]),
        },
    };
}

function forEachLevel<Value>(
    create: (level: DetailLevel) => Value,
): Readonly<Record<DetailLevel, Value>> {
    return { 0: create(0), 1: create(1), 2: create(2) };
}
