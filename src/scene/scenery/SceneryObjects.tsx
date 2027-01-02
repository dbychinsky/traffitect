import { useMemo, type ReactElement } from 'react';
import { Color, Matrix4, Vector3 } from 'three';
import { PLANT_DETAIL_LIMITS } from '#/scene/lod/detailLevels';
import { LodObjects } from '#/scene/lod/LodObjects';
import type { LodObject } from '#/scene/lod/lodInstances';
import { resolveLandscape } from '#/scenery/landscape';
import type { SceneryObject } from '#/scenery/scenery';
import {
    getSceneryModel,
    getSceneryAsphaltModel,
    getSceneryScale,
} from '#/scene/scenery/sceneryGeometry';
import { getPlantLook, isPlantKind } from '#/scene/scenery/plants/plantLook';
import { plantMaterial } from '#/scene/scenery/plants/plantMaterial';
import { GroundOcclusionMap } from '#/scene/surfaces/GroundOcclusionMap';
import type { GroundOccluder } from '#/scene/surfaces/groundOcclusion';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { parkingAsphaltMaterial } from '#/scene/scenery/parkingAsphaltMaterial';
import {
    getSceneryFlagMount,
    getSceneryFlagpole,
} from '#/scene/scenery/sceneryFlag';
import { WindFlag } from '#/scene/scenery/WindFlag';

/**
 * Renders the buildings and surroundings of the map.
 *
 * All objects with the same appearance and detail share one instanced mesh, so
 * the number of draw calls does not grow with the size of a town.
 */
export function SceneryObjects(): ReactElement {
    const mapScenery = useRoadEditorStore((state) => state.scenery);
    const network = useRoadEditorStore((state) => state.network);
    const depots = useRoadEditorStore((state) => state.depots);
    const scenery = useMemo(
        () => resolveLandscape(mapScenery, network, depots),
        [depots, mapScenery, network],
    );
    const objects: readonly LodObject[] = useMemo(
        () =>
            scenery
                .filter(({ kind }) => !isPlantKind(kind))
                .map(createSceneryLodObject),
        [scenery],
    );
    const plants: readonly LodObject[] = useMemo(
        () => scenery.flatMap(createPlantLodObjects),
        [scenery],
    );
    const asphaltObjects: readonly LodObject[] = useMemo(
        () =>
            scenery.flatMap((object) => {
                const model = getSceneryAsphaltModel(
                    object.kind,
                    object.variant,
                );
                return model === null
                    ? []
                    : [{ ...createSceneryLodObject(object), model }];
            }),
        [scenery],
    );

    const occluders: readonly GroundOccluder[] = useMemo(
        () => [
            ...objects.map((object) => ({ ...object, weight: 1 })),
            ...plants.map((object) => ({
                ...object,
                weight: CROWN_OCCLUSION,
            })),
        ],
        [objects, plants],
    );

    return (
        <>
            <GroundOcclusionMap occluders={occluders} />
            <LodObjects
                name="scenery"
                objects={objects}
                renderOrder={RAISED_OBJECT_RENDER_ORDER}
            />
            <LodObjects
                limits={PLANT_DETAIL_LIMITS}
                material={plantMaterial}
                name="plants"
                objects={plants}
                renderOrder={RAISED_OBJECT_RENDER_ORDER}
                // Crowns overlap many times, and painted shade already gives them
                // depth, so reading the shadow map for each leaf is not worth it.
                shouldReceiveShadow={false}
            />
            <LodObjects
                name="scenery-asphalt"
                objects={asphaltObjects}
                material={parkingAsphaltMaterial}
            />
            {scenery.map((object) => {
                const pole = getSceneryFlagpole(object.kind);
                if (pole === null) return null;
                return (
                    <group
                        key={object.id}
                        position={[object.position.x, 0, object.position.z]}
                        rotation={[0, object.rotationRadians, 0]}
                        scale={getSceneryScale(object.kind, object.variant)}
                    >
                        <WindFlag
                            position={pole}
                            mount={getSceneryFlagMount(object.kind)}
                        />
                    </group>
                );
            })}
        </>
    );
}

/**
 * Buildings and plants come before the ground and the roads, so the graphics card
 * skips the covered pixels of these large surfaces.
 */
const RAISED_OBJECT_RENDER_ORDER: number = -1;
/** Light reaches the ground below a crown from the side. */
const CROWN_OCCLUSION: number = 0.6;
/** The plants of a building already have their colours. */
const UNPAINTED: Color = new Color(1, 1, 1);

/** Returns a plant, or the plants on the site of a building. */
function createPlantLodObjects(object: SceneryObject): readonly LodObject[] {
    const { id, kind } = object;
    const { matrix, model } = createSceneryLodObject(object);
    if (isPlantKind(kind)) {
        const { scale, tone } = getPlantLook(id, kind);

        return [{ matrix: matrix.scale(scale), model, paint: tone }];
    }

    return model.plants === undefined
        ? []
        : [{ matrix, model: model.plants, paint: UNPAINTED }];
}

function createSceneryLodObject({
    kind,
    position,
    rotationRadians,
    variant,
}: SceneryObject): LodObject {
    const scale: number = getSceneryScale(kind, variant);

    return {
        matrix: new Matrix4()
            .makeRotationY(rotationRadians)
            .scale(new Vector3(scale, scale, scale))
            .setPosition(position.x, 0, position.z),
        model: getSceneryModel(kind, variant),
    };
}
