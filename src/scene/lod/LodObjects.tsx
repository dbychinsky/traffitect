import { useFrame } from '@react-three/fiber';
import { useMemo, type ReactElement } from 'react';
import type { Material } from 'three';
import {
    createLodInstances,
    type LodInstances,
    type LodObject,
} from '#/scene/lod/lodInstances';
import type { DetailLimits } from '#/scene/lod/detailLevels';
import { miniatureMaterial } from '#/scene/models/modelParts';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';

interface LodObjectsProps {
    /** Uses the limits of ordinary models by default. */
    readonly limits?: DetailLimits;
    /** Uses the shared model material by default. */
    readonly material?: Material;
    readonly name: string;
    readonly objects: readonly LodObject[];
    /** Draws the whole group before or after other objects. */
    readonly renderOrder?: number;
    readonly shouldReceiveShadow?: boolean;
}

/**
 * Renders static models with the detail that the current camera needs.
 *
 * React creates the instances only when the list of objects changes. The frame
 * loop then changes them directly, and only while the camera moves or a level changes.
 */
export function LodObjects({
    limits,
    material = miniatureMaterial,
    name,
    objects,
    renderOrder = 0,
    shouldReceiveShadow = true,
}: LodObjectsProps): ReactElement {
    const instances: LodInstances = useMemo(
        () =>
            createLodInstances(objects, {
                limits,
                material,
                name,
                shouldReceiveShadow,
            }),
        [limits, material, name, objects, shouldReceiveShadow],
    );
    useResourceDisposal(instances, disposeResource);
    useFrame(({ camera, size }, deltaSeconds) => {
        instances.update(camera, size.height, deltaSeconds);
    });

    return (
        <primitive
            dispose={null}
            object={instances.group}
            renderOrder={renderOrder}
        />
    );
}
