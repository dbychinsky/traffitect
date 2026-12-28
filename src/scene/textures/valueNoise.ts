/** Evaluates periodic noise in [0, 1] at tile coordinates in [0, 1). */
export type PeriodicNoise = (u: number, v: number) => number;

/** Creates smooth periodic noise with the given number of cells per tile. */
export function createValueNoise(period: number, seed: number): PeriodicNoise {
    const lattice: Float32Array = new Float32Array(period * period);

    for (let index: number = 0; index < lattice.length; index += 1) {
        lattice[index] = unitFromHash(
            hashCoordinates(index % period, Math.floor(index / period), seed),
        );
    }

    return (u: number, v: number): number => {
        const scaledU: number = u * period;
        const scaledV: number = v * period;
        const cellU: number = Math.floor(scaledU);
        const cellV: number = Math.floor(scaledV);
        const blendU: number = smootherstep(scaledU - cellU);
        const blendV: number = smootherstep(scaledV - cellV);
        const u0: number = wrapIndex(cellU, period);
        const u1: number = wrapIndex(cellU + 1, period);
        const row0: number = wrapIndex(cellV, period) * period;
        const row1: number = wrapIndex(cellV + 1, period) * period;
        const top: number =
            lattice[row0 + u0] +
            (lattice[row0 + u1] - lattice[row0 + u0]) * blendU;
        const bottom: number =
            lattice[row1 + u0] +
            (lattice[row1 + u1] - lattice[row1 + u0]) * blendU;

        return top + (bottom - top) * blendV;
    };
}

/** Returns a deterministic 32-bit hash of integer coordinates. */
export function hashCoordinates(x: number, y: number, seed: number): number {
    let hash: number =
        Math.imul(x, 374_761_393) +
        Math.imul(y, 668_265_263) +
        Math.imul(seed, 2_246_822_519);
    hash = Math.imul(hash ^ (hash >>> 13), 1_274_126_177);

    return (hash ^ (hash >>> 16)) >>> 0;
}

/** Converts a hash to a number in [0, 1). */
export function unitFromHash(hash: number): number {
    return (hash & 0xff_ffff) / 0x100_0000;
}

function wrapIndex(index: number, period: number): number {
    return ((index % period) + period) % period;
}

function smootherstep(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
}
