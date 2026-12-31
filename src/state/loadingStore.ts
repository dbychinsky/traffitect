import { create } from 'zustand';

interface LoadingState {
    readonly message: string | null;
}

/** Tracks a map operation while the interface is blocked. */
export const useLoadingStore = create<LoadingState>(() => ({ message: null }));

/**
 * Shows the loading state before running a map operation.
 *
 * The operation remains on the main thread; yielding allows the overlay to paint.
 * An operation that starts during another one waits for its end.
 */
export async function runWithLoading(
    message: string,
    operation: () => void | Promise<void>,
): Promise<void> {
    while (useLoadingStore.getState().message !== null) {
        await waitForNextChange();
    }
    useLoadingStore.setState({ message });
    try {
        await nextPaint();
        await operation();
        await nextPaint();
    } finally {
        useLoadingStore.setState({ message: null });
    }
}

function waitForNextChange(): Promise<void> {
    return new Promise((resolve) => {
        const unsubscribe = useLoadingStore.subscribe(() => {
            unsubscribe();
            resolve();
        });
    });
}

function nextPaint(): Promise<void> {
    return new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
}
