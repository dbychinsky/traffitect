import { useFrame } from '@react-three/fiber';
import {
    Suspense,
    useMemo,
    useRef,
    type ReactElement,
    type ReactNode,
    type RefObject,
} from 'react';
import { Matrix4, Vector3, type Group } from 'three';
import type { RoadPoint } from '#/roads/model';
import { TRAFFIC_SIGN_DIMENSIONS } from '#/roads/trafficSignDimensions';
import {
    createLodInstances,
    type LodInstances,
} from '#/scene/lod/lodInstances';
import { miniatureMaterial } from '#/scene/models/modelParts';
import { TEXT_PLACEHOLDER_NAME } from '#/scene/text/textPlaceholder';
import {
    SIGN_DETAIL_LIMITS,
    SIGN_FACE_HEIGHT,
    SIGN_FACE_OFFSET,
    SIGN_MAGNIFICATION,
    signFaceMaterial,
    type SignModels,
} from '#/scene/roads/trafficSignModels';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';

/** Describes one roadside sign. */
export interface SignInstance {
    readonly id: string;
    /** Text of the sign. It uses the coordinates of the sign face. */
    readonly label: ReactNode;
    readonly models: SignModels;
    readonly position: RoadPoint;
    readonly rotationY: number;
}

/**
 * Renders roadside signs with one draw call for each kind of face.
 *
 * Every text is a separate mesh. The text therefore exists only for the signs
 * that are close enough to read it.
 */
export function SignInstances({
    signs,
}: {
    readonly signs: readonly SignInstance[];
}): ReactElement {
    const labels: RefObject<Group | null> = useRef<Group>(null);
    const faces: LodInstances = useMemo(
        () =>
            createLodInstances(
                signs.map((sign) => ({
                    matrix: createSignMatrix(sign),
                    model: sign.models.face,
                })),
                {
                    limits: SIGN_DETAIL_LIMITS,
                    magnification: SIGN_MAGNIFICATION,
                    material: signFaceMaterial,
                    name: 'sign-faces',
                },
            ),
        [signs],
    );
    const posts: LodInstances = useMemo(
        () =>
            createLodInstances(
                signs.map((sign) => ({
                    matrix: createSignMatrix(sign),
                    model: sign.models.post,
                })),
                {
                    limits: SIGN_DETAIL_LIMITS,
                    magnification: SIGN_MAGNIFICATION,
                    material: miniatureMaterial,
                    name: 'sign-posts',
                },
            ),
        [signs],
    );
    useResourceDisposal(faces, disposeResource);
    useResourceDisposal(posts, disposeResource);
    useFrame(({ camera, size }, deltaSeconds) => {
        faces.update(camera, size.height, deltaSeconds);
        posts.update(camera, size.height, deltaSeconds);
        labels.current?.children.forEach((label, index) => {
            label.visible = faces.getLevel(index) === 0;
        });
    });

    return (
        <>
            <primitive dispose={null} object={faces.group} />
            <primitive dispose={null} object={posts.group} />
            {/* The signs do not wait for the font of their texts. */}
            <Suspense fallback={<group name={TEXT_PLACEHOLDER_NAME} />}>
                <group ref={labels}>
                    {signs.map(({ id, label, position, rotationY }) => (
                        <group
                            key={id}
                            position={[position.x, 0, position.z]}
                            rotation-y={rotationY}
                            scale={TRAFFIC_SIGN_DIMENSIONS.scale}
                        >
                            <group
                                position={[
                                    0,
                                    SIGN_FACE_HEIGHT,
                                    SIGN_FACE_OFFSET,
                                ]}
                            >
                                {label}
                            </group>
                        </group>
                    ))}
                </group>
            </Suspense>
        </>
    );
}

function createSignMatrix({ position, rotationY }: SignInstance): Matrix4 {
    const { scale } = TRAFFIC_SIGN_DIMENSIONS;

    return new Matrix4()
        .makeRotationY(rotationY)
        .scale(new Vector3(scale, scale, scale))
        .setPosition(position.x, 0, position.z);
}
