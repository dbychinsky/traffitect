import { describe, expect, it } from 'vitest';
import { ASSETS } from '#/assetGallery/registry/assetRegistry';
import {
    getCameraDirection,
    getFirstLook,
    moveLook,
} from '#/assetGallery/stage/assetLook';

describe('asset looks', () => {
    it.each(ASSETS)('starts $id above the ground', (asset) => {
        const look = getFirstLook(asset);

        expect(getCameraDirection(asset, look).y).toBeGreaterThan(0);
        // The limits must not move the camera when a user only zooms.
        expect(moveLook(look, {})).toEqual(look);
    });

    it('keeps the camera above the ground and near the model', () => {
        const look = getFirstLook(ASSETS[0]);

        const low = moveLook(look, { elevation: -5, zoom: 0 });
        expect(low.elevation).toBeGreaterThan(0);
        expect(low.zoom).toBeGreaterThan(0);
        expect(moveLook(look, { elevation: 5 }).elevation).toBeLessThan(
            Math.PI / 2,
        );
    });
});
