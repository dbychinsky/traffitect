import {
    Box3,
    ClampToEdgeWrapping,
    Color,
    LinearFilter,
    Mesh,
    NoBlending,
    OrthographicCamera,
    PlaneGeometry,
    RedFormat,
    Scene,
    ShaderMaterial,
    Vector3,
    WebGLRenderTarget,
    type WebGLRenderer,
} from 'three';
import type { LodObject } from '#/scene/lod/lodInstances';
import { surfaceUniforms } from '#/scene/surfaces/surfaceShading';

/** Describes an object that hides the sky from the ground around it. */
export interface GroundOccluder extends Pick<LodObject, 'matrix' | 'model'> {
    /** One for an object that stands on the ground, less for a tree crown. */
    readonly weight: number;
}

const OUTLINE_SIZE: number = 2048;
const MAP_SIZE: number = 1024;
/** Open ground around all objects, where the shade fades out. */
const MARGIN: number = 2;
const CAMERA_HEIGHT: number = 50;
/** Lower parts belong to the ground: walks, curbs, and markings. */
const MINIMUM_HEIGHT: number = 0.12;
/** Distances over which an object shades the ground. */
const NEAR_REACH: number = 0.16;
const FAR_REACH: number = 0.6;
const SAMPLE_COUNT: number = 20;

/** Contains the map of the objects on the ground and releases it. */
export interface GroundOcclusion {
    readonly dispose: () => void;
}

/**
 * Draws all objects from above once and blurs their outlines. The surfaces of
 * the ground read the result, so soft contact shade costs one texture sample
 * and no draw call in a frame.
 */
export function renderGroundOcclusion(
    renderer: WebGLRenderer,
    occluders: readonly GroundOccluder[],
): GroundOcclusion {
    const bounds = new Box3();
    const scene = new Scene();
    const materials = new Map<number, ShaderMaterial>();
    for (const { matrix, model, weight } of occluders) {
        if (model.shadow === null) continue;
        const geometry = model.shadow.near;
        geometry.computeBoundingBox();
        if (geometry.boundingBox === null) continue;
        bounds.union(geometry.boundingBox.clone().applyMatrix4(matrix));
        const material = materials.get(weight) ?? createOutlineMaterial(weight);
        materials.set(weight, material);
        const mesh = new Mesh(geometry, material);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(matrix);
        scene.add(mesh);
    }
    if (bounds.isEmpty()) return { dispose: () => undefined };

    const center = bounds.getCenter(new Vector3());
    const extent = bounds.getSize(new Vector3());
    const size: number = Math.max(extent.x, extent.z) + MARGIN * 2;
    const camera = new OrthographicCamera(
        -size / 2,
        size / 2,
        size / 2,
        -size / 2,
        0.1,
        CAMERA_HEIGHT + 1,
    );
    camera.position.set(center.x, CAMERA_HEIGHT, center.z);
    // The top of the picture is the side of positive z, as in the shaders.
    camera.up.set(0, 0, 1);
    camera.lookAt(center.x, 0, center.z);

    const outlines = createTarget(OUTLINE_SIZE, true);
    const map = createTarget(MAP_SIZE, false);
    const blur = createBlurMaterial(outlines, size);
    const screen = new Mesh(new PlaneGeometry(2, 2), blur);
    screen.frustumCulled = false;
    const screenScene = new Scene();
    screenScene.add(screen);

    const previousTarget = renderer.getRenderTarget();
    const previousColor = renderer.getClearColor(new Color());
    const previousAlpha: number = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(outlines);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(map);
    renderer.render(screenScene, camera);
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(previousColor, previousAlpha);

    outlines.dispose();
    blur.dispose();
    screen.geometry.dispose();
    materials.forEach((material) => material.dispose());

    const { groundOcclusion, occlusionArea } = surfaceUniforms;
    const empty = groundOcclusion.value;
    groundOcclusion.value = map.texture;
    // The camera looks down with z up, so the x axis of the picture is mirrored.
    occlusionArea.value.set(center.x, center.z, 1 / size);

    return {
        dispose: () => {
            if (groundOcclusion.value === map.texture) {
                groundOcclusion.value = empty;
            }
            map.dispose();
        },
    };
}

function createTarget(size: number, hasDepth: boolean): WebGLRenderTarget {
    return new WebGLRenderTarget(size, size, {
        depthBuffer: hasDepth,
        format: RedFormat,
        generateMipmaps: false,
        magFilter: LinearFilter,
        minFilter: LinearFilter,
        wrapS: ClampToEdgeWrapping,
        wrapT: ClampToEdgeWrapping,
    });
}

function createOutlineMaterial(weight: number): ShaderMaterial {
    return new ShaderMaterial({
        blending: NoBlending,
        fragmentShader: `
            varying float vHeight;
            void main() {
                gl_FragColor = vec4( vHeight > ${MINIMUM_HEIGHT} ? ${weight.toFixed(2)} : 0.0, 0.0, 0.0, 1.0 );
            }`,
        vertexShader: `
            varying float vHeight;
            void main() {
                vec4 place = modelMatrix * vec4( position, 1.0 );
                vHeight = place.y;
                gl_Position = projectionMatrix * viewMatrix * place;
            }`,
    });
}

/** Averages the outlines over a near and a far circle around each place. */
function createBlurMaterial(
    { texture }: WebGLRenderTarget,
    size: number,
): ShaderMaterial {
    return new ShaderMaterial({
        blending: NoBlending,
        depthTest: false,
        depthWrite: false,
        fragmentShader: `
            uniform sampler2D outlines;
            varying vec2 vUv;
            float getCover( float reach ) {
                float total = 0.0;
                for ( int index = 0; index < ${SAMPLE_COUNT}; index += 1 ) {
                    float share = sqrt( ( float( index ) + 0.5 ) / ${SAMPLE_COUNT}.0 );
                    float angle = float( index ) * 2.39996;
                    total += texture2D( outlines, vUv + vec2( cos( angle ), sin( angle ) ) * share * reach ).r;
                }
                return total / ${SAMPLE_COUNT}.0;
            }
            void main() {
                float cover = 0.9 * getCover( ${(NEAR_REACH / size).toFixed(7)} )
                    + 0.9 * getCover( ${(FAR_REACH / size).toFixed(7)} );
                gl_FragColor = vec4( min( cover, 1.0 ), 0.0, 0.0, 1.0 );
            }`,
        uniforms: { outlines: { value: texture } },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                // Mirrors the picture back, so its axes follow x and z.
                vUv = vec2( 1.0 - uv.x, uv.y );
                gl_Position = vec4( position.xy, 0.0, 1.0 );
            }`,
    });
}
