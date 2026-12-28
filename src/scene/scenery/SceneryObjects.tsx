import {
    useLayoutEffect,
    useMemo,
    useRef,
    type ReactElement,
    type RefObject,
} from 'react';
import { Matrix4, type InstancedMesh } from 'three';
import type { SceneryObject } from '#/scenery/scenery';
import { miniatureMaterial } from '#/scene/models/modelParts';
import { getSceneryGeometry } from '#/scene/scenery/sceneryGeometry';
import { useRoadEditorStore } from '#/state/roadEditorStore';

/**
 * Renders the buildings and surroundings of the map.
 *
 * All objects with the same appearance share one instanced mesh, and they never
 * move, so the number of draw calls does not grow with the size of a town.
 */
export function SceneryObjects(): ReactElement {
    const scenery = useRoadEditorStore((state) => state.scenery);
    const groups: ReadonlyMap<string, readonly SceneryObject[]> = useMemo(
        () => groupByAppearance(scenery),
        [scenery],
    );

    return (
        <group name="scenery">
            {[...groups].map(([key, objects]) => (
                <SceneryInstances key={key} objects={objects} />
            ))}
        </group>
    );
}

function SceneryInstances({
    objects,
}: {
    readonly objects: readonly SceneryObject[];
}): ReactElement {
    const meshRef: RefObject<InstancedMesh | null> =
        useRef<InstancedMesh>(null);
    const [{ kind, variant }] = objects;

    useLayoutEffect(() => {
        const mesh: InstancedMesh | null = meshRef.current;
        if (mesh === null) return;

        const matrix: Matrix4 = new Matrix4();
        objects.forEach(({ position, rotationRadians }, index) => {
            matrix
                .makeRotationY(rotationRadians)
                .setPosition(position.x, 0, position.z);
            mesh.setMatrixAt(index, matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();

        // Releases only the instance matrices; the model is shared.
        return () => void mesh.dispose();
    }, [objects]);

    return (
        <instancedMesh
            ref={meshRef}
            args={[
                getSceneryGeometry(kind, variant),
                miniatureMaterial,
                objects.length,
            ]}
            castShadow
            dispose={null}
            raycast={ignoreRaycast}
            receiveShadow
        />
    );
}

/** Keeps road construction and selection working through the scenery. */
function ignoreRaycast(): void {}

function groupByAppearance(
    scenery: readonly SceneryObject[],
): ReadonlyMap<string, readonly SceneryObject[]> {
    const groups: Map<string, SceneryObject[]> = new Map();
    for (const object of scenery) {
        const key: string = `${object.kind}:${object.variant}`;
        const group: SceneryObject[] | undefined = groups.get(key);
        if (group === undefined) groups.set(key, [object]);
        else group.push(object);
    }

    return groups;
}
