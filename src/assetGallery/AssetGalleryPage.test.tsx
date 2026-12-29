import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AssetGalleryPage from '#/assetGallery/AssetGalleryPage';
import { ASSETS, findAssets } from '#/assetGallery/registry/assetRegistry';
import type { AssetView } from '#/assetGallery/stage/AssetStage';
import { useThumbnailStore } from '#/assetGallery/stage/thumbnailStore';

const stage = vi.hoisted(() => ({
    view: null as AssetView | null,
}));

/** The test environment has no WebGL. */
vi.mock('#/assetGallery/stage/AssetStage', () => ({
    AssetStage: ({ view }: { readonly view: AssetView | null }) => {
        stage.view = view;

        return <canvas data-testid="stage" />;
    },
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
    useThumbnailStore.setState({
        angles: new Map(),
        images: new Map(),
        live: null,
        queue: [],
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

function getCards(): readonly HTMLElement[] {
    return within(screen.getByRole('main')).getAllByRole('button');
}

function openSedan(): void {
    fireEvent.click(screen.getByRole('button', { name: /^Sedan/ }));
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
        expect(useThumbnailStore.getState().queue).toEqual(['vehicle-sedan']);

        showCards(false);
        expect(useThumbnailStore.getState().queue).toEqual([]);
    });

    describe('rotation in a card', () => {
        const getSedan = (): HTMLElement =>
            screen.getByRole('button', { name: /^Sedan/ });

        function press(moves: readonly number[]): void {
            const picture = getSedan().firstElementChild;
            if (!(picture instanceof HTMLElement)) {
                throw new Error('Expected a picture.');
            }
            // The test environment does not capture pointers.
            picture.setPointerCapture = vi.fn();
            const pointer = { button: 0, isPrimary: true, pointerId: 1 };
            fireEvent.pointerDown(picture, { ...pointer, clientX: 100 });
            for (const clientX of moves) {
                fireEvent.pointerMove(picture, { ...pointer, clientX });
            }
        }

        function lift(): void {
            const picture = getSedan().firstElementChild;
            if (picture === null) throw new Error('Expected a picture.');
            fireEvent.pointerUp(picture, { pointerId: 1 });
            fireEvent.click(picture, { detail: 1 });
        }

        it('rotates the model with a drag and does not open it', () => {
            render(<AssetGalleryPage />);
            press([103, 150]);
            const { angles, live } = useThumbnailStore.getState();
            expect(angles.get('vehicle-sedan')).toBeGreaterThan(0);
            expect(live).toMatchObject({
                assetId: 'vehicle-sedan',
                isHeld: true,
            });
            expect(getSedan().querySelector('canvas')).toBe(live?.canvas);

            lift();

            expect(screen.queryByRole('dialog')).toBeNull();
            expect(useThumbnailStore.getState().live?.isHeld).toBe(false);
        });

        it('opens the model after a press without a drag', () => {
            render(<AssetGalleryPage />);
            press([102]);
            lift();

            expect(screen.getByRole('dialog', { name: 'Sedan' })).toBeVisible();
            expect(useThumbnailStore.getState().live).toBeNull();
        });

        it('opens the model with a click after an earlier drag', () => {
            render(<AssetGalleryPage />);
            press([150]);
            lift();
            press([]);
            lift();

            expect(screen.getByRole('dialog', { name: 'Sedan' })).toBeVisible();
        });

        it('continues from the last angle with the arrow keys', () => {
            render(<AssetGalleryPage />);
            const getAngle = (): number =>
                useThumbnailStore.getState().angles.get('vehicle-sedan') ?? 0;
            fireEvent.keyDown(getSedan(), { key: 'ArrowRight' });
            fireEvent.keyDown(getSedan(), { key: 'ArrowRight' });
            const angle = getAngle();
            fireEvent.keyUp(getSedan(), { key: 'ArrowRight' });
            expect(useThumbnailStore.getState().live?.isHeld).toBe(false);

            fireEvent.keyDown(getSedan(), { key: 'ArrowLeft' });

            expect(getAngle()).toBeCloseTo(angle / 2);
        });

        it('keeps the last picture of a card when another one rotates', () => {
            const { complete, release, rotate } = useThumbnailStore.getState();
            rotate('first', 1);
            release('first');
            rotate('second', 1);
            expect(useThumbnailStore.getState().queue).toEqual(['first']);

            complete('first', 'data:,');

            expect(useThumbnailStore.getState().queue).toEqual([]);
            expect(useThumbnailStore.getState().live?.assetId).toBe('second');
        });
    });

    it('changes the look of the opened model', () => {
        render(<AssetGalleryPage />);
        expect(stage.view).toBeNull();
        openSedan();
        const viewer = within(screen.getByRole('dialog', { name: 'Sedan' }));

        fireEvent.click(viewer.getByRole('button', { name: '2 Minimal' }));
        fireEvent.click(viewer.getByRole('button', { name: 'Wireframe' }));
        fireEvent.click(viewer.getByRole('button', { name: 'Paint 3' }));
        fireEvent.click(viewer.getByRole('button', { name: 'Brake lights' }));

        expect(stage.view).toMatchObject({
            isWireframe: true,
            options: { lamps: { brake: true }, level: 2, paintIndex: 2 },
        });
    });

    it('offers only the controls that a model supports', () => {
        render(<AssetGalleryPage />);
        fireEvent.click(screen.getByRole('button', { name: /^Traffic cone/ }));
        const viewer = within(screen.getByRole('dialog'));

        expect(viewer.getByRole('group', { name: 'Camera' })).toBeVisible();
        for (const name of ['Level of detail', 'Lights', 'Paint', 'Variant']) {
            expect(viewer.queryByRole('group', { name })).toBeNull();
        }
    });

    it('closes with Escape, returns the focus, and keeps one canvas', async () => {
        render(<AssetGalleryPage />);
        const canvas = screen.getByTestId('stage');
        openSedan();
        const dialog = screen.getByRole('dialog');
        expect(dialog).toHaveFocus();
        expect(screen.getByTestId('stage')).toBe(canvas);

        fireEvent.keyDown(dialog, { key: 'Escape' });

        expect(screen.queryByRole('dialog')).toBeNull();
        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: /^Sedan/ }),
            ).toHaveFocus(),
        );
        expect(screen.getByTestId('stage')).toBe(canvas);
    });
});
