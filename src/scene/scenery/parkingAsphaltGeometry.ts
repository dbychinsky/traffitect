import { BufferGeometry, Color, Float32BufferAttribute, Sphere } from 'three';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import type { LodModel } from '#/scene/lod/lodModel';
import { ASPHALT_TEXTURE_TILE_SIZE } from '#/scene/roads/asphaltTexture';
import { sceneColors } from '#/shared/theme/colors';

const ASPHALT_COLOR = new Color(sceneColors.sceneryLot);
const COLOR_TOLERANCE: number = 0.0001;
const SURFACE_OFFSET: number = 0.001;

/**
 * Extracts horizontal asphalt faces for a textured parking surface.
 *
 * The original model remains intact; the overlay stays below its painted markings.
 */
export function createParkingAsphaltModel(model: LodModel): LodModel | null {
    const levels = {
        0: createSurface(model.levels[0]),
        1: createSurface(model.levels[1]),
        2: createSurface(model.levels[2]),
    } satisfies Record<DetailLevel, BufferGeometry>;
    if (levels[0].getAttribute('position').count === 0) {
        Object.values(levels).forEach((geometry) => geometry.dispose());
        return null;
    }

    return { key: `${model.key}-asphalt`, levels, shadow: null };
}

function createSurface(source: BufferGeometry): BufferGeometry {
    const positions = source.getAttribute('position');
    const colors = source.getAttribute('color');
    const normals = source.getAttribute('normal');
    const index = source.getIndex();
    const vertices: number[] = [];
    const uvs: number[] = [];
    const count: number = index?.count ?? positions.count;

    for (let offset = 0; offset < count; offset += 3) {
        const triangle: number[] = [0, 1, 2].map((step) =>
            index === null ? offset + step : index.getX(offset + step),
        );
        if (
            !triangle.every(
                (vertex) =>
                    normals.getY(vertex) > 0.99 &&
                    isAsphaltColor(
                        colors.getX(vertex),
                        colors.getY(vertex),
                        colors.getZ(vertex),
                    ),
            )
        )
            continue;
        for (const vertex of triangle) {
            const x: number = positions.getX(vertex);
            const z: number = positions.getZ(vertex);
            vertices.push(x, positions.getY(vertex) + SURFACE_OFFSET, z);
            uvs.push(
                x / ASPHALT_TEXTURE_TILE_SIZE,
                z / ASPHALT_TEXTURE_TILE_SIZE,
            );
        }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.computeVertexNormals();
    if (source.boundingSphere === null) source.computeBoundingSphere();
    geometry.boundingSphere = source.boundingSphere?.clone() ?? new Sphere();
    return geometry;
}

function isAsphaltColor(red: number, green: number, blue: number): boolean {
    const shade: number = green / ASPHALT_COLOR.g;
    return (
        Math.abs(red - ASPHALT_COLOR.r * shade) < COLOR_TOLERANCE &&
        Math.abs(blue - ASPHALT_COLOR.b * shade) < COLOR_TOLERANCE
    );
}
