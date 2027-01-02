import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import {
    createVehicleBodyShell,
    VEHICLE_GROUND_Y,
} from '#/scene/vehicles/models/vehicleBodyGeometry';
import { VEHICLE_BODY_STYLES } from '#/scene/vehicles/models/vehicleBodyStyles';
import { VEHICLE_FACES } from '#/scene/vehicles/models/vehicleFaces';
import { createVehicleSignalLampGeometries } from '#/scene/vehicles/models/vehicleSignalLamps';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';

const STYLES = Object.values(VEHICLE_TYPES).flatMap((definition) =>
    VEHICLE_BODY_STYLES[definition.id].map((style) => ({ definition, style })),
);

describe('vehicle faces', () => {
    it('gives every ordinary body style a front of its own', () => {
        const fronts: readonly string[] = STYLES.filter(
            ({ definition }) => definition.category !== 'emergency-vehicle',
        ).map(({ style }) => {
            const { bumper, grille, headlight } = VEHICLE_FACES[style.id];

            return JSON.stringify([
                bumper,
                grille?.frame,
                grille?.pattern,
                headlight.shape,
                headlight.count,
            ]);
        });

        expect(new Set(fronts).size).toBe(fronts.length);
    });

    it.each(STYLES)(
        'keeps the lamps of the $style.id apart on the nose and the tail',
        ({ style }) => {
            const { grille, headlight, tail } = VEHICLE_FACES[style.id];

            // The fog lamps and the grille never lie on a headlight.
            expect(headlight.range[0]).toBeGreaterThan(
                grille === null || grille.heights[0] > headlight.heights[1]
                    ? 0.3
                    : grille.half,
            );
            expect(tail.turn.range[0]).toBeGreaterThanOrEqual(
                tail.brake.range[0],
            );
            for (const { range } of [headlight, tail.brake, tail.turn]) {
                expect(range[0]).toBeLessThan(range[1]);
                expect(range[1]).toBeLessThan(1);
            }
        },
    );

    it.each(STYLES)(
        'shows the turn signals of the $style.id from above',
        ({ definition, style }) => {
            const { left, right } = createVehicleSignalLampGeometries(
                style,
                definition,
            );
            const shell = createVehicleBodyShell(style, definition);

            for (const lamp of [left, right]) {
                for (const end of [-1, 1]) {
                    const highest: number = getHighest(lamp, end);
                    const x: number = (end * definition.length * 0.96) / 2;

                    expect(highest - VEHICLE_GROUND_Y).toBeGreaterThan(
                        shell.getSection(x).belt,
                    );
                }
            }
        },
    );
});

/** Returns the height of a lamp at the front (1) or at the rear (-1). */
function getHighest(geometry: BufferGeometry, end: number): number {
    const positions = geometry.getAttribute('position');

    return Math.max(
        ...Array.from({ length: positions.count }, (_, index) => index)
            .filter((index) => positions.getX(index) * end > 0)
            .map((index) => positions.getY(index)),
    );
}
