import { NeutralToneMapping, type ToneMapping } from 'three';

/** Describes the light of the scene and how the renderer shows it. */
interface SceneLook {
    /** Share of light that the ground loses beside an object. */
    readonly contactStrength: number;
    readonly exposure: number;
    readonly shadowRadius: number;
    /** Sky light from above and light that the ground reflects. */
    readonly sky: {
        readonly color: string;
        readonly groundColor: string;
        readonly intensity: number;
    };
    readonly sun: { readonly color: string; readonly intensity: number };
    /** Colours of the largest surfaces, which set the mood with the light. */
    readonly surfaces: {
        readonly asphalt: string;
        readonly ground: string;
        readonly sidewalk: string;
    };
    readonly toneMapping: ToneMapping;
}

/**
 * The approved look "Balanced Miniature": a warm sun in neutral surroundings.
 *
 * The sun is more than twice as strong as the sky. A shadow is then about three
 * times darker than the light, which gives the scene its depth.
 */
export const sceneLook: SceneLook = {
    contactStrength: 0.72,
    exposure: 1.34,
    shadowRadius: 4,
    sky: { color: '#e9eef4', groundColor: '#afa48f', intensity: 1.12 },
    sun: { color: '#ffebcd', intensity: 2.6 },
    surfaces: {
        asphalt: '#e6e6ec',
        ground: '#96a271',
        sidewalk: '#dad2c8',
    },
    toneMapping: NeutralToneMapping,
};
