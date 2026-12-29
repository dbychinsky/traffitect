import { useFrame } from '@react-three/fiber';
import { useMemo, type ReactElement } from 'react';
import type { Material } from 'three';
import {
    createLodInstances,
    type LodInstances,
    type LodObject,
} from '#/scene/lod/lodInstances';
import { miniatureMaterial } from '#/scene/models/modelParts';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';

interface LodObjectsProps {
    /** Uses the shared model material by default. */
    readonly material?: Material;
    readonly name: string;
    readonly objects: readonly LodObject[];
}

/**
 * Renders static models with the detail that the current camera needs.
 *
 * React creates the instances only when the list of objects changes. The frame
 * loop then changes them directly, and only while the camera moves or a level changes.
 */
export function LodObjects({
    material = miniatureMaterial,
    name,
    objects,
}: LodObjectsProps): ReactElement {
    const instances: LodInstances = useMemo(
        () => createLodInstances(objects, { material, name }),
        [material, name, objects],
    );
    useResourceDisposal(instances, disposeResource);
    useFrame(({ camera, size }, deltaSeconds) => {
        instances.update(camera, size.height, deltaSeconds);
    });

    return <primitive dispose={null} object={instances.group} />;
}
