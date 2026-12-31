import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WindFlag } from '#/scene/scenery/WindFlag';
import * as motion from '#/scene/scenery/flagClothMotion';

const frame = vi.hoisted(() => ({
    callback: null as
        null | ((state: { clock: { elapsedTime: number } }) => void),
}));

vi.mock('@react-three/fiber', () => ({
    useFrame: (callback: NonNullable<typeof frame.callback>) => {
        frame.callback = callback;
    },
}));

describe('WindFlag in the scene', () => {
    afterEach(() => {
        frame.callback = null;
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('updates the visible cloth on successive frames', () => {
        const update = vi.spyOn(motion, 'updateFlagCloth');
        render(<WindFlag position={[0, 0, 0]} />);
        expect(frame.callback).not.toBeNull();
        if (frame.callback === null)
            throw new Error('Expected a frame callback.');
        frame.callback({ clock: { elapsedTime: 1 } });
        frame.callback({ clock: { elapsedTime: 2 } });
        expect(update.mock.calls.map((call) => call[1])).toEqual([1, 2]);
    });

    it('animates the map flag when reduced motion is requested', () => {
        vi.stubGlobal('matchMedia', () => ({
            matches: true,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
        }));
        const update = vi.spyOn(motion, 'updateFlagCloth');
        render(<WindFlag position={[0, 0, 0]} />);
        if (frame.callback === null)
            throw new Error('Expected a frame callback.');
        frame.callback({ clock: { elapsedTime: 1 } });
        expect(update.mock.calls.map((call) => call[1])).toEqual([1]);
    });

    it('animates a flag hanging from a bracket', () => {
        const update = vi.spyOn(motion, 'updateFlagCloth');
        render(<WindFlag position={[0, 0, 0]} mount="hanging" />);
        if (frame.callback === null)
            throw new Error('Expected a frame callback.');
        frame.callback({ clock: { elapsedTime: 1 } });
        frame.callback({ clock: { elapsedTime: 2 } });
        expect(update.mock.calls.map((call) => call[1])).toEqual([1, 2]);
    });

    it('keeps gallery previews still', () => {
        const update = vi.spyOn(motion, 'updateFlagCloth');
        render(<WindFlag position={[0, 0, 0]} isAnimated={false} />);
        if (frame.callback === null)
            throw new Error('Expected a frame callback.');
        frame.callback({ clock: { elapsedTime: 1 } });
        expect(update).not.toHaveBeenCalled();
    });
});
