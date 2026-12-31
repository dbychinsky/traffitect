import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import {
    createFlagCloth,
    FLAG_ATTACHMENT_HEIGHT,
    FLAG_POLE_GAP,
} from '#/scene/scenery/americanFlag';
import { buildAtDetail, miniatureMaterial } from '#/scene/models/modelParts';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import type { FlagMount, FlagpolePosition } from '#/scene/scenery/sceneryFlag';
import {
    createFlagClothMotion,
    updateFlagCloth,
} from '#/scene/scenery/flagClothMotion';

const FLAG_LEVELS = {
    0: buildAtDetail(0, createFlagCloth),
    1: buildAtDetail(1, createFlagCloth),
    2: buildAtDetail(2, createFlagCloth),
};
/**
 * Draws the flag separately from its stationary pole.
 *
 * Gallery pictures keep it still; the map updates the cloth without React state.
 */
export function WindFlag({
    position,
    level = 0,
    isAnimated = true,
    mount = 'pole',
}: {
    readonly position: FlagpolePosition;
    readonly level?: DetailLevel;
    readonly isAnimated?: boolean;
    readonly mount?: FlagMount;
}): ReactElement {
    const cloth = useMemo(
        () => createFlagClothMotion(FLAG_LEVELS[level]),
        [level],
    );
    const wasMoving = useRef(false);

    useEffect(() => () => cloth.geometry.dispose(), [cloth]);

    useFrame(({ clock }) => {
        if (isAnimated) {
            updateFlagCloth(cloth, clock.elapsedTime);
        } else if (wasMoving.current) {
            updateFlagCloth(cloth, null);
        }
        wasMoving.current = isAnimated;
    });

    return (
        <group
            position={position}
            rotation={mount === 'hanging' ? [0, 0, Math.PI / 2] : [0, 0, 0]}
            scale={mount === 'hanging' ? 0.7 : 1}
        >
            <mesh
                name="wind-flag"
                position={
                    mount === 'hanging'
                        ? [FLAG_POLE_GAP, -FLAG_ATTACHMENT_HEIGHT, 0]
                        : [0, 0, 0]
                }
                geometry={cloth.geometry}
                material={miniatureMaterial}
                dispose={null}
                raycast={() => undefined}
            />
        </group>
    );
}
