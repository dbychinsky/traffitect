import { Vector3, type Vector3Tuple } from 'three';
import type { Panel } from '#/scene/vehicles/models/emergencyLivery';
import type { VehicleFinish } from '#/scene/vehicles/models/vehicleBodyFinishes';
import type {
    SurfaceBuilder,
    SurfacePoint,
} from '#/scene/vehicles/models/vehicleBodySurface';

/* Solid parts for the equipment on a vehicle body. */

const UP: Vector3 = new Vector3(0, 1, 0);

/** Adds a box between its lowest and its highest corner. */
export function addBox(
    surface: SurfaceBuilder,
    finish: VehicleFinish,
    [low, high]: readonly [low: Vector3Tuple, high: Vector3Tuple],
): void {
    for (const axis of [0, 1, 2]) {
        const first: number = (axis + 1) % 3;
        const second: number = (axis + 2) % 3;
        for (const [value, isHigh] of [
            [high[axis], true],
            [low[axis], false],
        ] as const) {
            const corners = (
                [
                    [low, low],
                    [high, low],
                    [high, high],
                    [low, high],
                ] as const
            ).map(([a, b]): Vector3Tuple => {
                const corner: Vector3Tuple = [0, 0, 0];
                corner[axis] = value;
                corner[first] = a[first];
                corner[second] = b[second];

                return corner;
            });
            surface.addQuad(finish, isHigh ? corners : corners.reverse());
        }
    }
}

/** Adds a straight bar with a rectangular section between two positions. */
export function addBeam(
    surface: SurfaceBuilder,
    finish: VehicleFinish,
    from: Vector3Tuple,
    to: Vector3Tuple,
    [height, width]: readonly [height: number, width: number],
): void {
    const start: Vector3 = new Vector3(...from);
    const end: Vector3 = new Vector3(...to);
    const along: Vector3 = end.clone().sub(start).normalize();
    const side: Vector3 = along.clone().cross(UP);
    // An upright bar has no direction to the side of its own.
    if (side.lengthSq() < 0.0001) side.set(0, 0, 1);
    side.normalize();
    const up: Vector3 = side.clone().cross(along);
    side.multiplyScalar(width / 2);
    up.multiplyScalar(height / 2);
    const getRing = (center: Vector3): readonly Vector3Tuple[] =>
        (
            [
                [-1, -1],
                [1, -1],
                [1, 1],
                [-1, 1],
            ] as const
        ).map(([a, b]) =>
            center
                .clone()
                .addScaledVector(side, a)
                .addScaledVector(up, b)
                .toArray(),
        );
    const first: readonly Vector3Tuple[] = getRing(start);
    const last: readonly Vector3Tuple[] = getRing(end);
    first.forEach((corner, index) => {
        const next: number = (index + 1) % first.length;
        surface.addQuad(finish, [corner, last[index], last[next], first[next]]);
    });
    surface.addQuad(finish, first);
    surface.addQuad(finish, [...last].reverse());
}

/** Adds a round detail on a flat panel, for example a gauge. */
export function addPanelDisc(
    surface: SurfaceBuilder,
    finish: VehicleFinish,
    panel: Panel,
    [along, y]: SurfacePoint,
    radius: number,
    offset: number,
): void {
    surface.addQuad(
        finish,
        Array.from({ length: 10 }, (_, index): Vector3Tuple => {
            const angle: number = (index / 10) * Math.PI * 2;

            return panel(
                along + Math.cos(angle) * radius,
                y + Math.sin(angle) * radius,
                offset,
            );
        }),
    );
}
