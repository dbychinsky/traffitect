import type { ReactElement } from 'react';
import {
    getBuildAreaBoundaryStrips,
    type BoundaryStrip,
} from '#/scene/buildAreaBoundaryStrips';
import { sceneColors } from '#/shared/theme/colors';

/**
 * Lies above the ground and below the roads.
 */
const BOUNDARY_ELEVATION: number = 0.02;

const BOUNDARY_STRIPS: readonly BoundaryStrip[] = getBuildAreaBoundaryStrips();

/**
 * Draws a white line around the area where roads can be built.
 */
export function BuildAreaBoundary(): ReactElement {
    return (
        <group name="build-area-boundary">
            {BOUNDARY_STRIPS.map((strip, index) => (
                <mesh
                    key={index}
                    position={[
                        strip.centerX,
                        BOUNDARY_ELEVATION,
                        strip.centerZ,
                    ]}
                    raycast={() => undefined}
                    rotation-x={-Math.PI / 2}
                >
                    <planeGeometry args={[strip.sizeX, strip.sizeZ]} />
                    <meshBasicMaterial color={sceneColors.roadMarking} />
                </mesh>
            ))}
        </group>
    );
}
