import { SCENE_SURFACE_SIZE } from '#/scene/sceneConstants';

/**
 * Width of the build area boundary line in scene metres.
 */
export const BOUNDARY_LINE_WIDTH: number = 0.12;

/**
 * Describes one straight strip of the boundary line on the ground plane.
 */
export interface BoundaryStrip {
    readonly centerX: number;
    readonly centerZ: number;
    readonly sizeX: number;
    readonly sizeZ: number;
}

/**
 * Returns the four strips that outline the square build area.
 */
export function getBuildAreaBoundaryStrips(
    areaSize: number = SCENE_SURFACE_SIZE,
    lineWidth: number = BOUNDARY_LINE_WIDTH,
): readonly BoundaryStrip[] {
    const half: number = areaSize / 2;
    const fullLength: number = areaSize + lineWidth;

    return [
        { centerX: 0, centerZ: -half, sizeX: fullLength, sizeZ: lineWidth },
        { centerX: 0, centerZ: half, sizeX: fullLength, sizeZ: lineWidth },
        { centerX: -half, centerZ: 0, sizeX: lineWidth, sizeZ: fullLength },
        { centerX: half, centerZ: 0, sizeX: lineWidth, sizeZ: fullLength },
    ];
}
