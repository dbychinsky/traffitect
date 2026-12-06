import { renderHook } from '@testing-library/react';
import { BufferGeometry } from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';

describe('useResourceDisposal', () => {
    it('disposes the previous geometry when it is replaced', () => {
        const first: BufferGeometry = new BufferGeometry();
        const second: BufferGeometry = new BufferGeometry();
        const firstDispose = vi.spyOn(first, 'dispose');
        const secondDispose = vi.spyOn(second, 'dispose');
        const { rerender } = renderHook(
            ({ geometry }: { readonly geometry: BufferGeometry }) =>
                useResourceDisposal(geometry, disposeResource),
            { initialProps: { geometry: first } },
        );

        rerender({ geometry: first });
        expect(firstDispose).not.toHaveBeenCalled();

        rerender({ geometry: second });
        expect(firstDispose).toHaveBeenCalledTimes(1);
        expect(secondDispose).not.toHaveBeenCalled();
    });

    it('disposes the current geometry on unmount', () => {
        const geometry: BufferGeometry = new BufferGeometry();
        const dispose = vi.spyOn(geometry, 'dispose');
        const { unmount } = renderHook(() =>
            useResourceDisposal(geometry, disposeResource),
        );

        unmount();

        expect(dispose).toHaveBeenCalledTimes(1);
    });

    it('accepts an absent resource', () => {
        const { unmount } = renderHook(() =>
            useResourceDisposal(null, disposeResource),
        );

        expect(() => unmount()).not.toThrow();
    });
});
