import { useMemo, type ReactElement } from 'react';
import { DoubleSide, type BufferGeometry } from 'three';
import type { RoadsideTreatment } from '#/roads/roadsideTreatment';
import {
    createRoadsideGeometry,
    ROADSIDE_CURB_TOP_MATERIAL_INDEX,
    ROADSIDE_FACE_MATERIAL_INDEX,
    ROADSIDE_LAWN_MATERIAL_INDEX,
    ROADSIDE_TOP_MATERIAL_INDEX,
    type CrosswalkArea,
} from '#/scene/roads/roadsideRenderGeometry';
import { getGroundMaterial } from '#/scene/groundMaterial';
import { getRoadsideTextures } from '#/scene/roads/roadsideTexture';
import type { RoadPavementLayout } from '#/roads/roadGeometry';
import type { SceneryObject } from '#/scenery/scenery';
import { getDrivewayAccesses } from '#/scene/roads/drivewayAccess';
import { sceneLook } from '#/scene/look/sceneLook';
import { createSurfaceShading } from '#/scene/surfaces/surfaceShading';
import { sceneColors } from '#/shared/theme/colors';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';

interface RoadsideSurfaceMeshProps {
    readonly layout: RoadPavementLayout;
    readonly treatment: RoadsideTreatment;
    readonly scenery?: readonly SceneryObject[];
    readonly crosswalks?: readonly CrosswalkArea[];
}

const shading = createSurfaceShading('paving');

/**
 * Renders the curb or sidewalk of one road layout with textured materials.
 *
 * Sidewalk tops use paving slabs. Curb tops and all vertical faces use curb
 * stones, so a sidewalk edge reads as a curb stone against the asphalt. The
 * lawns beside residential streets share the material of the meadow.
 */
export function RoadsideSurfaceMesh({
    layout,
    treatment,
    scenery,
    crosswalks,
}: RoadsideSurfaceMeshProps): ReactElement | null {
    const geometry: BufferGeometry = useMemo(
        () =>
            createRoadsideGeometry(
                layout,
                treatment,
                getDrivewayAccesses(scenery ?? []),
                crosswalks,
            ),
        [crosswalks, layout, treatment, scenery],
    );
    useResourceDisposal(geometry, disposeResource);

    if (treatment === 'none') {
        return null;
    }

    const textures = getRoadsideTextures();
    const isSidewalk: boolean = treatment === 'sidewalk';

    return (
        <mesh geometry={geometry} receiveShadow>
            <meshLambertMaterial
                {...shading}
                attach={`material-${ROADSIDE_TOP_MATERIAL_INDEX}`}
                color={
                    isSidewalk
                        ? sceneLook.surfaces.sidewalk
                        : sceneColors.roadCurbTop
                }
                map={isSidewalk ? textures.sidewalk : textures.curb}
                side={DoubleSide}
            />
            <meshLambertMaterial
                {...shading}
                attach={`material-${ROADSIDE_FACE_MATERIAL_INDEX}`}
                color={
                    isSidewalk
                        ? sceneColors.roadSidewalkFace
                        : sceneColors.roadCurbFace
                }
                map={textures.curb}
                side={DoubleSide}
            />
            <meshLambertMaterial
                {...shading}
                attach={`material-${ROADSIDE_CURB_TOP_MATERIAL_INDEX}`}
                color={sceneColors.roadCurbTop}
                map={textures.curb}
                side={DoubleSide}
            />
            <primitive
                attach={`material-${ROADSIDE_LAWN_MATERIAL_INDEX}`}
                dispose={null}
                object={getGroundMaterial()}
            />
        </mesh>
    );
}
