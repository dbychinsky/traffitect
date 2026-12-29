const ROUTE: string = 'assets';

/** Address of the gallery page under the base path of the application. */
export const ASSET_GALLERY_URL: string = `${import.meta.env.BASE_URL}${ROUTE}`;

/** Returns whether a path opens the gallery instead of the game. */
export function isAssetGalleryPath(
    pathname: string,
    url: string = ASSET_GALLERY_URL,
): boolean {
    return pathname === url || pathname === `${url}/`;
}
