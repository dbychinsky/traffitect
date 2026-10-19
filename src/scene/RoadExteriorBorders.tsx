import { useEffect, useMemo, type ReactElement } from 'react';
import * as THREE from 'three';
import type { CompiledRoadGeometry } from '#/geometry/roadGeometryTypes';
import { sceneColors } from '#/shared/theme/colors';
import { PAVEMENT_HEIGHT } from './compiledPavementGeometry';
import { calculateRoadExteriorBoundarySegments } from './roadBoundaryGeometry';

interface RoadExteriorBordersProps {
    readonly compiledGeometry?: CompiledRoadGeometry;
}

/** Renders only the external edges of the canonical pavement union. */
export function RoadExteriorBorders({
    compiledGeometry,
}: RoadExteriorBordersProps): ReactElement | null {
    const geometry = useMemo(() => {
        if (compiledGeometry === undefined) {
            return undefined;
        }
        const segments =
            calculateRoadExteriorBoundarySegments(compiledGeometry);
        const positions = segments.flatMap(({ start, end }) => [
            start.x,
            0,
            start.z,
            end.x,
            0,
            end.z,
        ]);
        const value = new THREE.BufferGeometry();
        value.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(positions, 3),
        );
        return value;
    }, [compiledGeometry]);

    useEffect(() => () => geometry?.dispose(), [geometry]);

    if (geometry === undefined) {
        return null;
    }
    return (
        <lineSegments
            geometry={geometry}
            position-y={PAVEMENT_HEIGHT + 0.006}
            raycast={ignoreRaycast}
        >
            <lineBasicMaterial color={sceneColors.pavementBorder} />
        </lineSegments>
    );
}

function ignoreRaycast(): void {
    return undefined;
}
