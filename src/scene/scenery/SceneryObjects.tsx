import { useMemo, type ReactElement } from 'react';
import { Matrix4, Vector3 } from 'three';
import { LodObjects } from '#/scene/lod/LodObjects';
import type { LodObject } from '#/scene/lod/lodInstances';
import { resolveLandscape } from '#/scenery/landscape';
import type { SceneryObject } from '#/scenery/scenery';
import {
    getSceneryModel,
    getSceneryAsphaltModel,
    getSceneryScale,
} from '#/scene/scenery/sceneryGeometry';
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
        () => scenery.map(createSceneryLodObject),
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

    return (
        <>
            <LodObjects name="scenery" objects={objects} />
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
