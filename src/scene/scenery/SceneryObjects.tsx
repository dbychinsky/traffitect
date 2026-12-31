import { useMemo, type ReactElement } from 'react';
import { Matrix4, Vector3 } from 'three';
import { LodObjects } from '#/scene/lod/LodObjects';
import type { LodObject } from '#/scene/lod/lodInstances';
import { resolveLandscape } from '#/scenery/landscape';
import type { SceneryObject } from '#/scenery/scenery';
import {
    getSceneryModel,
    getSceneryScale,
} from '#/scene/scenery/sceneryGeometry';
import { useRoadEditorStore } from '#/state/roadEditorStore';

/**
 * Renders the buildings and surroundings of the map.
 *
 * All objects with the same appearance and detail share one instanced mesh, so
 * the number of draw calls does not grow with the size of a town.
 */
export function SceneryObjects(): ReactElement {
    const mapScenery = useRoadEditorStore((state) => state.scenery);
    const network = useRoadEditorStore((state) => state.network);
    const scenery = useMemo(
        () => resolveLandscape(mapScenery, network),
        [mapScenery, network],
    );
    const objects: readonly LodObject[] = useMemo(
        () => scenery.map(createSceneryLodObject),
        [scenery],
    );

    return <LodObjects name="scenery" objects={objects} />;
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
