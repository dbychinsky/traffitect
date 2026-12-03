import {
    LinearMipmapLinearFilter,
    NoColorSpace,
    RepeatWrapping,
    SRGBColorSpace,
    Texture,
    TextureLoader,
} from 'three';
import {
    ASPHALT_TEXTURE_URLS,
    loadAsphaltTextures,
} from '#/scene/roads/asphaltTexture';

class RecordingTextureLoader extends TextureLoader {
    readonly urls: string[] = [];

    override load(url: string): Texture<HTMLImageElement> {
        this.urls.push(url);

        return new Texture<HTMLImageElement>();
    }
}

describe('loadAsphaltTextures', () => {
    it('loads the colour, normal, and roughness maps', () => {
        const loader = new RecordingTextureLoader();

        loadAsphaltTextures(loader);

        expect(loader.urls).toEqual([
            ASPHALT_TEXTURE_URLS.map,
            ASPHALT_TEXTURE_URLS.normalMap,
            ASPHALT_TEXTURE_URLS.roughnessMap,
        ]);
    });

    it('uses sRGB only for the colour map', () => {
        const textures = loadAsphaltTextures(new RecordingTextureLoader());

        expect(textures.map.colorSpace).toBe(SRGBColorSpace);
        expect(textures.normalMap.colorSpace).toBe(NoColorSpace);
        expect(textures.roughnessMap.colorSpace).toBe(NoColorSpace);
    });

    it('creates repeating mipmapped textures', () => {
        const textures = loadAsphaltTextures(new RecordingTextureLoader());

        for (const texture of Object.values(textures)) {
            expect(texture.wrapS).toBe(RepeatWrapping);
            expect(texture.wrapT).toBe(RepeatWrapping);
            expect(texture.minFilter).toBe(LinearMipmapLinearFilter);
            expect(texture.anisotropy).toBeGreaterThan(1);
        }
    });
});
