import { BufferAttribute, DynamicDrawUsage, type BufferGeometry } from 'three';
import { FLAG_POLE_GAP, FLAG_WIDTH } from '#/scene/scenery/americanFlag';

const DRAPE: number = 0.085;
const WIND_AMPLITUDE: number = 0.045;
const VERTICAL_AMPLITUDE: number = 0.09;
const WIND_SPEED: number = 2.2;
const WAVE_LENGTH: number = 5;

/**
 * Holds the unchanged vertex positions for a flag's independently animated mesh.
 */
export interface FlagClothMotion {
    readonly geometry: BufferGeometry;
    readonly restPositions: Float32Array;
}

/** Creates an independently deformable copy of a shared flag geometry. */
export function createFlagClothMotion(source: BufferGeometry): FlagClothMotion {
    const geometry: BufferGeometry = source.clone();
    const position = geometry.getAttribute('position');
    if (position instanceof BufferAttribute)
        position.setUsage(DynamicDrawUsage);
    const restPositions = new Float32Array(position.array);
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    if (geometry.boundingSphere !== null)
        geometry.boundingSphere.radius +=
            DRAPE + WIND_AMPLITUDE + VERTICAL_AMPLITUDE;
    const cloth: FlagClothMotion = { geometry, restPositions };
    updateFlagCloth(cloth, null);
    return cloth;
}

/**
 * Applies gravity and wind while the edge attached to the pole stays fixed.
 *
 * Null time means a stationary draped flag.
 */
export function updateFlagCloth(
    { geometry, restPositions }: FlagClothMotion,
    seconds: number | null,
): void {
    const positions = geometry.getAttribute('position');
    for (let index = 0; index < positions.count; index += 1) {
        const x: number = restPositions[index * 3];
        const y: number = restPositions[index * 3 + 1];
        const z: number = restPositions[index * 3 + 2];
        const distance: number = Math.min(
            1,
            Math.max(0, (-x - FLAG_POLE_GAP) / FLAG_WIDTH),
        );
        const wave: number =
            seconds === null
                ? 0
                : distance *
                  Math.sin(seconds * WIND_SPEED - distance * WAVE_LENGTH);
        positions.setXYZ(
            index,
            x,
            y - DRAPE * distance * distance + VERTICAL_AMPLITUDE * wave,
            z + WIND_AMPLITUDE * wave,
        );
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
}
