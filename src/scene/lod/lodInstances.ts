import {
    Group,
    Matrix4,
    Sphere,
    Vector3,
    type BufferGeometry,
    type Camera,
    type Color,
    type Material,
} from 'three';
import {
    advanceDetailFade,
    createDetailFade,
    type DetailFade,
} from '#/scene/lod/detailFade';
import {
    isBelowLimit,
    MINIMUM_OBJECT_PIXELS,
    MINIMUM_SHADOW_PIXELS,
    MODEL_DETAIL_LIMITS,
    selectDetailLevel,
    type DetailLevel,
    type DetailLimits,
} from '#/scene/lod/detailLevels';
import {
    createFadeBatch,
    createFadeMaterial,
    type FadeBatch,
} from '#/scene/lod/fadeBatch';
import {
    createInstanceBatch,
    createShadowBatch,
    type InstanceBatch,
} from '#/scene/lod/instanceBatch';
import type { LodModel } from '#/scene/lod/lodModel';
import {
    canCastShadow,
    createLodView,
    getPixelsPerUnit,
    updateLodView,
    type LodView,
} from '#/scene/lod/lodView';

/** Places one static model in the scene. */
export interface LodObject {
    readonly matrix: Matrix4;
    readonly model: LodModel;
    /** Either all objects with the same model have a paint or none. */
    readonly paint?: Color;
}

/** Keeps objects readable that would become too small on the screen. */
export interface LodMagnification {
    readonly maximum: number;
    /** Scale in pixels per unit below which the objects start to grow. */
    readonly pixelsPerUnit: number;
}

/** Describes a group of static objects with one material. */
export interface LodInstancesOptions {
    readonly limits?: DetailLimits;
    readonly magnification?: LodMagnification;
    readonly material: Material;
    readonly name: string;
    /** Shows the shadows of other objects. True by default. */
    readonly shouldReceiveShadow?: boolean;
}

/** Draws many static objects with a few instanced draw calls. */
export interface LodInstances {
    readonly dispose: () => void;
    /** Returns the level that an object has now. */
    readonly getLevel: (index: number) => DetailLevel;
    readonly group: Group;
    /**
     * Selects what to draw for a camera. It does nothing and returns false
     * while the camera and the viewport stay the same and no level changes.
     */
    readonly update: (
        camera: Camera,
        viewportHeight: number,
        deltaSeconds: number,
    ) => boolean;
}

interface LevelBatches {
    readonly fading: Readonly<Record<DetailLevel, FadeBatch>>;
    readonly full: Readonly<Record<DetailLevel, InstanceBatch>>;
}

interface ShadowBatches {
    readonly far: InstanceBatch;
    readonly near: InstanceBatch;
}

/** Contains the changing state of one object. */
interface ObjectState {
    readonly bounds: Sphere;
    readonly detail: DetailFade;
    isShadowless: boolean | null;
    isTiny: boolean | null;
    readonly levels: LevelBatches;
    readonly matrix: Matrix4;
    readonly paint: Color | undefined;
    readonly shadow: ShadowBatches | null;
}

const scaledMatrix: Matrix4 = new Matrix4();
const scaleVector: Vector3 = new Vector3();
const visibleBounds: Sphere = new Sphere();

/** Creates the instanced meshes for a fixed list of objects. */
export function createLodInstances(
    objects: readonly LodObject[],
    {
        limits = MODEL_DETAIL_LIMITS,
        magnification,
        material,
        name,
        shouldReceiveShadow = true,
    }: LodInstancesOptions,
): LodInstances {
    const group: Group = new Group();
    group.name = name;
    const batches: Omit<InstanceBatch, 'add'>[] = [];
    const addBatch = <Batch extends InstanceBatch | FadeBatch>(
        batch: Batch,
    ): Batch => {
        batches.push(batch);
        group.add(batch.mesh);

        return batch;
    };
    const fadeMaterial: Material = createFadeMaterial(material);
    const states: readonly ObjectState[] = createStates(
        objects,
        material,
        fadeMaterial,
        shouldReceiveShadow,
        addBatch,
    );
    let isFading: boolean = false;
    const view: LodView = createLodView();

    function draw(state: ObjectState, id: number, deltaSeconds: number): void {
        const { bounds, detail, levels, matrix, paint, shadow } = state;
        const pixelsPerUnit: number = getPixelsPerUnit(view, bounds.center);
        const diameter: number = bounds.radius * 2 * pixelsPerUnit;
        state.isTiny = isBelowLimit(
            diameter,
            MINIMUM_OBJECT_PIXELS,
            state.isTiny,
        );
        state.isShadowless = isBelowLimit(
            diameter,
            MINIMUM_SHADOW_PIXELS,
            state.isShadowless,
        );
        const growth: number = getGrowth(magnification, pixelsPerUnit);
        visibleBounds.set(bounds.center, bounds.radius * growth);
        const placed: Matrix4 =
            growth === 1
                ? matrix
                : scaledMatrix
                      .copy(matrix)
                      .scale(scaleVector.setScalar(growth));
        // A growing object has a new matrix for every camera position.
        const fixedId: number | undefined = growth === 1 ? id : undefined;

        const isVisible: boolean =
            !state.isTiny && view.frustum.intersectsSphere(visibleBounds);
        const level: DetailLevel = advanceDetailFade(
            detail,
            selectDetailLevel(pixelsPerUnit, limits, detail.level),
            deltaSeconds,
            isVisible,
        );
        if (isVisible && detail.previous === null) {
            levels.full[level].add(placed, paint, fixedId);
        } else if (isVisible && detail.previous !== null) {
            isFading = true;
            levels.fading[level].add(placed, detail.progress, 'in', paint);
            levels.fading[detail.previous].add(
                placed,
                detail.progress,
                'out',
                paint,
            );
        }
        if (
            shadow !== null &&
            !state.isShadowless &&
            canCastShadow(view, visibleBounds)
        ) {
            (level === 2 ? shadow.far : shadow.near).add(
                placed,
                undefined,
                fixedId,
            );
        }
    }

    return {
        dispose: () => {
            batches.forEach((batch) => batch.dispose());
            fadeMaterial.dispose();
        },
        getLevel: (index) => states[index].detail.level ?? 0,
        group,
        update: (camera, viewportHeight, deltaSeconds) => {
            const isChanged: boolean = updateLodView(
                view,
                camera,
                viewportHeight,
            );
            if (!isChanged && !isFading) return false;

            isFading = false;
            batches.forEach((batch) => batch.reset());
            states.forEach((state, id) => draw(state, id, deltaSeconds));
            batches.forEach((batch) => batch.commit());

            return true;
        },
    };
}

function createStates(
    objects: readonly LodObject[],
    material: Material,
    fadeMaterial: Material,
    receiveShadow: boolean,
    addBatch: <Batch extends InstanceBatch | FadeBatch>(batch: Batch) => Batch,
): readonly ObjectState[] {
    const modelCounts: ReadonlyMap<string, number> = countKeys(
        objects.map(({ model }) => model.key),
    );
    const shadowCounts: ReadonlyMap<string, number> = countKeys(
        objects.flatMap(({ model }) => model.shadow?.key ?? []),
    );
    const levelBatches: Map<string, LevelBatches> = new Map();
    const shadowBatches: Map<string, ShadowBatches> = new Map();

    function getShadowBatches({ shadow }: LodModel): ShadowBatches | null {
        if (shadow === null) return null;
        const existing = shadowBatches.get(shadow.key);
        if (existing !== undefined) return existing;

        const create = (geometry: BufferGeometry): InstanceBatch =>
            addBatch(
                createShadowBatch(
                    geometry,
                    shadowCounts.get(shadow.key) ?? 0,
                    `${shadow.key}-shadow`,
                ),
            );
        const created: ShadowBatches = {
            far: create(shadow.far),
            near: create(shadow.near),
        };
        shadowBatches.set(shadow.key, created);

        return created;
    }

    function getLevelBatches(model: LodModel): LevelBatches {
        const existing = levelBatches.get(model.key);
        if (existing !== undefined) return existing;

        const create = (level: DetailLevel): InstanceBatch =>
            addBatch(
                createInstanceBatch(
                    model.levels[level],
                    material,
                    modelCounts.get(model.key) ?? 0,
                    { name: `${model.key}-${level}`, receiveShadow },
                ),
            );
        const createFading = (level: DetailLevel): FadeBatch =>
            addBatch(
                createFadeBatch(
                    model.levels[level],
                    fadeMaterial,
                    modelCounts.get(model.key) ?? 0,
                    { name: `${model.key}-${level}-fade`, receiveShadow },
                ),
            );
        const created: LevelBatches = {
            fading: {
                0: createFading(0),
                1: createFading(1),
                2: createFading(2),
            },
            full: { 0: create(0), 1: create(1), 2: create(2) },
        };
        levelBatches.set(model.key, created);

        return created;
    }

    return objects.map(({ matrix, model, paint }) => ({
        bounds: getBounds(model).applyMatrix4(matrix),
        detail: createDetailFade(),
        isShadowless: null,
        isTiny: null,
        levels: getLevelBatches(model),
        matrix,
        paint,
        // Models with the same key can still cast different shadows.
        shadow: getShadowBatches(model),
    }));
}

function countKeys(keys: readonly string[]): ReadonlyMap<string, number> {
    const counts: Map<string, number> = new Map();
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);

    return counts;
}

function getBounds({ levels }: LodModel): Sphere {
    const geometry: BufferGeometry = levels[0];
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();

    return geometry.boundingSphere?.clone() ?? new Sphere();
}

function getGrowth(
    magnification: LodMagnification | undefined,
    pixelsPerUnit: number,
): number {
    if (magnification === undefined) return 1;

    return Math.min(
        Math.max(magnification.pixelsPerUnit / pixelsPerUnit, 1),
        magnification.maximum,
    );
}
