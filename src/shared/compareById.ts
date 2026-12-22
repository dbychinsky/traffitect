/**
 * Provides deterministic ordering for entities by their identifier.
 */
export function compareById(
    first: { readonly id: string },
    second: { readonly id: string },
): number {
    return first.id.localeCompare(second.id);
}
