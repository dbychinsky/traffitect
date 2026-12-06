import { useMemo, type ReactElement } from 'react';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { RoadPoint } from '#/roads/model';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';

/**
 * Renders a polyline as independent Three.js line segments above the road
 * surface.
 */
export function ScenePathLine({
    color,
    elevation,
    opacity,
    points,
}: ScenePathLineProps): ReactElement | null {
    const geometry: BufferGeometry | null = useMemo(
        () => createLineGeometry(points, elevation),
        [elevation, points],
    );
    useResourceDisposal(geometry, disposeResource);

    if (geometry === null) {
        return null;
    }

    return (
        <lineSegments geometry={geometry} raycast={ignoreRaycast}>
            <lineBasicMaterial
                color={color}
                opacity={opacity}
                transparent={opacity < 1}
            />
        </lineSegments>
    );
}

interface ScenePathLineProps {
    readonly color: string;
    readonly elevation: number;
    readonly opacity: number;
    readonly points: readonly RoadPoint[];
}

function createLineGeometry(
    points: readonly RoadPoint[],
    elevation: number,
): BufferGeometry | null {
    if (points.length < 2) {
        return null;
    }

    const positions: number[] = [];

    for (let index: number = 1; index < points.length; index += 1) {
        positions.push(
            points[index - 1].x,
            elevation,
            points[index - 1].z,
            points[index].x,
            elevation,
            points[index].z,
        );
    }

    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));

    return geometry;
}

function ignoreRaycast(): void {}
