import { useEffect } from 'react';

/**
 * Releases a memoized GPU resource when it is replaced or unmounted.
 *
 * React Three Fiber disposes objects that it creates from JSX elements, but it
 * does not dispose objects passed through props such as `geometry={...}`.
 * Components that memoize such resources must release them explicitly.
 *
 * `dispose` must be a stable function, such as a module-level function.
 * Disposing a geometry that is still rendered is safe: three.js uploads it
 * again on the next render, which keeps React StrictMode remounts correct.
 */
export function useResourceDisposal<T>(
    resource: T,
    dispose: (resource: T) => void,
): void {
    useEffect(() => () => dispose(resource), [dispose, resource]);
}

/**
 * Disposes an optional geometry or other disposable resource.
 */
export function disposeResource(
    resource: { readonly dispose: () => void } | null,
): void {
    resource?.dispose();
}
