import {
    LinearMipmapLinearFilter,
    RepeatWrapping,
    SRGBColorSpace,
    Texture,
    TextureLoader,
} from 'three';
import {
    ASPHALT_TEXTURE_URL,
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
    it('loads only the colour map', () => {
        const loader = new RecordingTextureLoader();

        loadAsphaltTextures(loader);

        expect(loader.urls).toEqual([ASPHALT_TEXTURE_URL]);
    });

    it('creates a repeating mipmapped colour texture', () => {
        const { map } = loadAsphaltTextures(new RecordingTextureLoader());

        expect(map.colorSpace).toBe(SRGBColorSpace);
        expect(map.wrapS).toBe(RepeatWrapping);
        expect(map.wrapT).toBe(RepeatWrapping);
        expect(map.minFilter).toBe(LinearMipmapLinearFilter);
        expect(map.anisotropy).toBeGreaterThan(1);
    });
});
