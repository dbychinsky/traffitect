import { afterEach, describe, expect, it, vi } from 'vitest';
import { runWithLoading, useLoadingStore } from '#/state/loadingStore';

describe('map loading', () => {
    afterEach(() => {
        useLoadingStore.setState({ message: null });
        vi.restoreAllMocks();
    });

    it('shows the message before the operation and clears it after painting', async () => {
        const operation = vi.fn();
        const result = runWithLoading('Loading map…', operation);
        expect(useLoadingStore.getState().message).toBe('Loading map…');
        expect(operation).not.toHaveBeenCalled();
        await result;
        expect(operation).toHaveBeenCalledOnce();
        expect(useLoadingStore.getState().message).toBeNull();
    });

    it('runs operations that start together one after another', async () => {
        const calls: string[] = [];
        await Promise.all(
            ['first', 'second', 'third'].map((name) =>
                runWithLoading(name, () => {
                    calls.push(
                        `${name}: ${useLoadingStore.getState().message}`,
                    );
                }),
            ),
        );

        expect(calls).toEqual([
            'first: first',
            'second: second',
            'third: third',
        ]);
        expect(useLoadingStore.getState().message).toBeNull();
    });

    it('clears the message and propagates an operation error', async () => {
        const result = runWithLoading('Loading map…', () => {
            throw new Error('Invalid map');
        });
        await expect(result).rejects.toThrow('Invalid map');
        expect(useLoadingStore.getState().message).toBeNull();
    });
});
