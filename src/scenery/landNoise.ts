/** Returns a number from zero to one that only depends on the text. */
export function getNoise(text: string): number {
    let hash: number = 2166136261;
    for (let index: number = 0; index < text.length; index += 1) {
        hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
    }
    // Mixes the last characters into all bits.
    hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
    hash = Math.imul(hash ^ (hash >>> 13), 3266489909);

    return ((hash ^ (hash >>> 16)) >>> 0) / 2 ** 32;
}

/**
 * Returns a value from zero to one that changes smoothly over the land.
 * Patches are about as large as the size; the name separates the patterns.
 */
export function getLandNoise(
    name: string,
    x: number,
    z: number,
    size: number,
): number {
    const column: number = Math.floor(x / size);
    const row: number = Math.floor(z / size);
    const blendX: number = smooth(x / size - column);
    const blendZ: number = smooth(z / size - row);
    const corner = (dx: number, dz: number): number =>
        getNoise(`${name}:${column + dx}:${row + dz}`);

    return mix(
        mix(corner(0, 0), corner(1, 0), blendX),
        mix(corner(0, 1), corner(1, 1), blendX),
        blendZ,
    );
}

/** Fades from zero to one between two edges. */
export function smoothBetween(
    start: number,
    end: number,
    value: number,
): number {
    return smooth(Math.min(1, Math.max(0, (value - start) / (end - start))));
}

function smooth(share: number): number {
    return share * share * (3 - 2 * share);
}

function mix(start: number, end: number, share: number): number {
    return start + (end - start) * share;
}
