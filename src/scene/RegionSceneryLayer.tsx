import type { ReactElement } from 'react';
import type { RegionSceneryPlacement } from '#/region/regionDefinition';
import { REGION_01 } from '#/region/regionDefinition';
import { sceneColors } from '#/shared/theme/colors';

const ignoreRaycast = (): void => undefined;

/** Renders authored region scenery without intercepting road input. */
export function RegionSceneryLayer(): ReactElement {
    return (
        <group>
            {REGION_01.scenery.map((placement) =>
                placement.kind === 'house' ? (
                    <LowPolyHouse key={placement.id} placement={placement} />
                ) : (
                    <LowPolyTree key={placement.id} placement={placement} />
                ),
            )}
        </group>
    );
}

interface SceneryPlacementProps {
    readonly placement: RegionSceneryPlacement;
}

function LowPolyHouse({ placement }: SceneryPlacementProps): ReactElement {
    const [width, depth] = placement.size;
    const bodyHeight: number = placement.variation === 1 ? 0.62 : 0.72;
    const roofRadius: number = Math.max(width, depth) * 0.52;

    return (
        <group
            position={[
                placement.position.x,
                placement.position.y,
                placement.position.z,
            ]}
            rotation-y={placement.rotationY}
            raycast={ignoreRaycast}
        >
            <mesh position={[0, bodyHeight / 2, 0]} raycast={ignoreRaycast}>
                <boxGeometry args={[width, bodyHeight, depth]} />
                <meshStandardMaterial
                    color={sceneColors.regionResidential}
                    roughness={0.92}
                />
            </mesh>
            <mesh
                position={[0, bodyHeight + 0.15, 0]}
                rotation-y={Math.PI / 4}
                raycast={ignoreRaycast}
            >
                <coneGeometry args={[roofRadius, 0.3, 4]} />
                <meshStandardMaterial
                    color={sceneColors.regionResidentialRoof}
                    roughness={0.96}
                />
            </mesh>
        </group>
    );
}

function LowPolyTree({ placement }: SceneryPlacementProps): ReactElement {
    const canopyRadius: number = placement.variation % 2 === 0 ? 0.42 : 0.34;

    return (
        <group
            position={[
                placement.position.x,
                placement.position.y,
                placement.position.z,
            ]}
            raycast={ignoreRaycast}
        >
            <mesh position={[0, 0.35, 0]} raycast={ignoreRaycast}>
                <cylinderGeometry args={[0.08, 0.11, 0.7, 6]} />
                <meshStandardMaterial
                    color={sceneColors.regionResidentialRoof}
                    roughness={1}
                />
            </mesh>
            <mesh position={[0, 0.92, 0]} raycast={ignoreRaycast}>
                <coneGeometry args={[canopyRadius, 1.2, 7]} />
                <meshStandardMaterial
                    color={
                        placement.variation % 2 === 0
                            ? sceneColors.regionTree
                            : sceneColors.regionTreeDark
                    }
                    roughness={1}
                />
            </mesh>
        </group>
    );
}
