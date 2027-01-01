import { useMemo, type ReactElement } from 'react';
import { Color, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import type { LodModel } from '#/scene/lod/lodModel';
import { plantMaterial } from '#/scene/scenery/plants/plantMaterial';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';

interface PlantPreviewProps {
    readonly level: DetailLevel;
    readonly model: LodModel;
    /** Tone of the leaves. Plants of a building already have theirs. */
    readonly tone?: Color;
}

/** Leaves no trace in the picture except for the shadow. */
const shadowMaterial: MeshBasicMaterial = new MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
});

/** Shows a plant as an instance, because its tone belongs to the instance. */
export function PlantPreview({
    level,
    model: { levels, shadow },
    tone,
}: PlantPreviewProps): ReactElement {
    const geometry = levels[level];
    const mesh: InstancedMesh = useMemo(() => {
        const instance = new InstancedMesh(geometry, plantMaterial, 1);
        instance.setMatrixAt(0, new Matrix4());
        instance.setColorAt(0, tone ?? new Color(1, 1, 1));
        instance.receiveShadow = true;

        return instance;
    }, [geometry, tone]);
    useResourceDisposal(mesh, disposeResource);

    return (
        <>
            <primitive dispose={null} object={mesh} />
            {shadow === null ? null : (
                <mesh
                    castShadow
                    dispose={null}
                    geometry={level === 2 ? shadow.far : shadow.near}
                    material={shadowMaterial}
                    name="plant-contact-shadow"
                />
            )}
        </>
    );
}
