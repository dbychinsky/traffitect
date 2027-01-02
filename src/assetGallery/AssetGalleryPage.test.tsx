import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AssetGalleryPage from '#/assetGallery/AssetGalleryPage';
import { ASSETS, findAssets } from '#/assetGallery/registry/assetRegistry';
import type { Asset } from '#/assetGallery/registry/assetTypes';
import type { AssetLook } from '#/assetGallery/stage/assetLook';
import {
    getLook,
    getNextAssetId,
    useThumbnailStore,
} from '#/assetGallery/stage/thumbnailStore';

const SEDAN: string = 'vehicle-sedan';

/** The test environment has no WebGL. */
vi.mock('#/assetGallery/stage/AssetStage', () => ({
    AssetStage: () => <canvas data-testid="stage" />,
}));

let showCards: (isIntersecting: boolean) => void;

beforeEach(() => {
    const callbacks: Set<(isIntersecting: boolean) => void> = new Set();
    showCards = (isIntersecting) =>
        callbacks.forEach((callback) => callback(isIntersecting));
    vi.stubGlobal(
        'IntersectionObserver',
        class {
            private readonly notify: (isIntersecting: boolean) => void;

            public constructor(
                callback: (entries: { isIntersecting: boolean }[]) => void,
            ) {
                this.notify = (isIntersecting) =>
                    callback([{ isIntersecting }]);
            }

            public observe(): void {
                callbacks.add(this.notify);
            }

            public disconnect(): void {
                callbacks.delete(this.notify);
            }
        },
    );
    window.localStorage.clear();
    useThumbnailStore.setState({
        live: null,
        looks: new Map(),
        pictures: new Map(),
        queue: [],
        triangleCounts: new Map(),
    });
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function getCards(): readonly HTMLElement[] {
    return within(screen.getByRole('main')).getAllByRole('article');
}

function getCard(name: string): HTMLElement {
    return screen.getByRole('article', { name });
}

function choose(card: HTMLElement, list: string, option: string): void {
    const select = within(card).getByRole('combobox', { name: list });
    const { value } = within(select).getByRole<HTMLOptionElement>('option', {
        name: option,
    });
    fireEvent.change(select, { target: { value } });
}

function press(parent: HTMLElement, name: string): void {
    fireEvent.click(within(parent).getByRole('button', { name }));
}

function getAsset(assetId: string): Asset {
    const asset = ASSETS.find(({ id }) => id === assetId);
    if (asset === undefined) throw new Error('Expected an asset.');

    return asset;
}

function getCurrentLook(assetId: string): AssetLook {
    return getLook(useThumbnailStore.getState(), getAsset(assetId));
}

function complete(assetId: string, look: AssetLook): void {
    act(() =>
        useThumbnailStore.getState().complete(getAsset(assetId), {
            image: 'data:,',
            look,
            unlitImage: null,
        }),
    );
}

describe('AssetGalleryPage', () => {
    it('shows one card for each asset of the selected category', () => {
        render(<AssetGalleryPage />);
        expect(getCards()).toHaveLength(ASSETS.length);

        fireEvent.click(
            within(screen.getByRole('navigation')).getByRole('button', {
                name: /^Nature/,
            }),
        );

        expect(getCards()).toHaveLength(findAssets('nature').length);
    });

    it('offers all assets again when a search finds nothing', () => {
        render(<AssetGalleryPage />);
        const search = screen.getByRole('searchbox');
        fireEvent.change(search, { target: { value: 'spaceship' } });

        expect(screen.getByText('No asset matches this search.')).toBeVisible();
        fireEvent.click(
            screen.getByRole('button', { name: 'Show all assets' }),
        );

        expect(search).toHaveValue('');
        expect(getCards()).toHaveLength(ASSETS.length);
    });

    it('requests pictures only for visible cards', () => {
        render(<AssetGalleryPage />);
        fireEvent.change(screen.getByRole('searchbox'), {
            target: { value: 'sedan' },
        });
        expect(useThumbnailStore.getState().queue).toEqual([]);

        showCards(true);
        expect(useThumbnailStore.getState().queue).toEqual([
            'vehicle-sedan',
            'vehicle-classic-sedan',
            'vehicle-police-sedan',
        ]);

        showCards(false);
        expect(useThumbnailStore.getState().queue).toEqual([]);
    });

    describe('cards per row', () => {
        const getButton = (name: string): HTMLElement =>
            within(
                screen.getByRole('group', { name: 'Cards per row' }),
            ).getByRole('button', { name });
        const getGrid = (): HTMLElement | null => getCards()[0].parentElement;

        it('shows five cards until the user chooses three', () => {
            const { unmount } = render(<AssetGalleryPage />);
            expect(getGrid()).toHaveAttribute('data-columns', '5');
            expect(getButton('5')).toHaveAttribute('aria-pressed', 'true');

            fireEvent.click(getButton('3'));

            expect(getGrid()).toHaveAttribute('data-columns', '3');
            expect(getButton('3')).toHaveAttribute('aria-pressed', 'true');
            expect(getButton('5')).toHaveAttribute('aria-pressed', 'false');

            // The choice stays after a reload.
            unmount();
            render(<AssetGalleryPage />);
            expect(getGrid()).toHaveAttribute('data-columns', '3');
        });

        it('still changes the grid without browser storage', () => {
            const fail = (): never => {
                throw new Error('Storage is unavailable.');
            };
            vi.spyOn(Storage.prototype, 'getItem').mockImplementation(fail);
            vi.spyOn(Storage.prototype, 'setItem').mockImplementation(fail);
            render(<AssetGalleryPage />);

            fireEvent.click(getButton('3'));

            expect(getGrid()).toHaveAttribute('data-columns', '3');
        });
    });

    describe('drag on a picture', () => {
        function drag(
            [x, y]: readonly [x: number, y: number],
            pointerType: string = 'mouse',
        ): HTMLElement {
            const picture = getCard('Sedan').firstElementChild;
            if (!(picture instanceof HTMLElement)) {
                throw new Error('Expected a picture.');
            }
            // The test environment does not capture pointers.
            picture.setPointerCapture = vi.fn();
            const pointer = { isPrimary: true, pointerId: 1, pointerType };
            fireEvent.pointerDown(picture, {
                ...pointer,
                button: 0,
                clientX: 100,
                clientY: 100,
            });
            fireEvent.pointerMove(picture, {
                ...pointer,
                clientX: 100 + x,
                clientY: 100 + y,
            });

            return picture;
        }

        it('rotates and tilts the model live until the pointer is lifted', () => {
            render(<AssetGalleryPage />);
            const picture = drag([50, 10]);
            const { angle, elevation } = getCurrentLook(SEDAN);
            expect(angle).toBeCloseTo(0.5);
            const { live } = useThumbnailStore.getState();
            expect(live).toMatchObject({ assetId: SEDAN, isHeld: true });
            expect(picture.querySelector('canvas')).toBe(live?.canvas);

            fireEvent.pointerUp(picture, { pointerId: 1 });
            expect(useThumbnailStore.getState().live?.isHeld).toBe(false);

            // The next drag continues from the last view.
            drag([-50, 10]);
            expect(getCurrentLook(SEDAN).angle).toBeCloseTo(0);
            expect(getCurrentLook(SEDAN).elevation).toBeCloseTo(
                elevation + 0.1,
            );
        });

        it('leaves a vertical swipe with a finger to the page', () => {
            render(<AssetGalleryPage />);
            drag([1, 60], 'touch');

            expect(useThumbnailStore.getState().live).toBeNull();
        });
    });

    it('changes the look of one card only', () => {
        render(<AssetGalleryPage />);
        const hatchback = getCurrentLook('vehicle-hatchback');
        const sedan = getCard('Sedan');
        choose(sedan, 'Paint', 'Blue');
        choose(sedan, 'Lights', 'Hazard lights');
        choose(sedan, 'Detail', '2 Minimal');
        choose(sedan, 'Display', 'Wireframe');
        press(sedan, 'Zoom in');

        const look = getCurrentLook(SEDAN);
        expect(look).toMatchObject({
            isWireframe: true,
            options: {
                lamps: { brake: false, left: true, right: true },
                level: 2,
                paintIndex: 2,
            },
        });
        expect(look.zoom).toBeLessThan(1);
        expect(
            within(sedan).getByRole('combobox', { name: 'Lights' }),
        ).toHaveDisplayValue('Hazard lights');
        expect(getCurrentLook('vehicle-hatchback')).toBe(hatchback);

        // Only the camera returns to its first position.
        press(sedan, 'Reset view');
        expect(getCurrentLook(SEDAN)).toMatchObject({
            isWireframe: true,
            options: look.options,
            zoom: 1,
        });
    });

    it('offers only the lists that a model supports', () => {
        render(<AssetGalleryPage />);
        const getLists = (name: string): readonly (string | null)[] =>
            [...getCard(name).querySelectorAll('label > span:first-child')].map(
                ({ textContent }) => textContent,
            );

        expect(getLists('Sedan')).toEqual([
            'Paint',
            'Lights',
            'Detail',
            'Display',
        ]);
        expect(getLists('Local shops')).toEqual([
            'Detail',
            'Display',
            'Variant',
        ]);
        expect(getLists('Traffic cone')).toEqual(['Display']);
        expect(
            within(getCard('STOP sign')).getByRole('combobox', {
                name: 'Detail',
            }),
        ).toHaveTextContent('0 Full1 Reduced');
    });

    it('shows the number of triangles on the card', () => {
        render(<AssetGalleryPage />);
        act(() => useThumbnailStore.getState().countTriangles(SEDAN, 6334));

        expect(
            within(getCard('Sedan')).getByText('6,334 triangles'),
        ).toBeVisible();
    });

    describe('order of the pictures', () => {
        const getNext = (): string | undefined =>
            getNextAssetId(useThumbnailStore.getState());

        it('draws a changed card before the requested ones', () => {
            render(<AssetGalleryPage />);
            act(() => useThumbnailStore.getState().request('depot'));
            press(getCard('Sedan'), 'Zoom in');
            expect(getNext()).toBe(SEDAN);

            complete(SEDAN, getCurrentLook(SEDAN));

            expect(useThumbnailStore.getState().live).toBeNull();
            expect(getNext()).toBe('depot');
        });

        it('draws again when the look changed during the last picture', () => {
            render(<AssetGalleryPage />);
            press(getCard('Sedan'), 'Zoom in');
            const oldLook = getCurrentLook(SEDAN);
            press(getCard('Sedan'), 'Zoom in');

            complete(SEDAN, oldLook);

            expect(getNext()).toBe(SEDAN);
        });

        it('does not request a finished picture again', () => {
            render(<AssetGalleryPage />);
            fireEvent.change(screen.getByRole('searchbox'), {
                target: { value: 'sedan' },
            });
            complete(SEDAN, getCurrentLook(SEDAN));
            act(() => showCards(true));

            expect(useThumbnailStore.getState().queue).not.toContain(SEDAN);
        });
    });
});
