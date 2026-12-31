import { describe, expect, it } from 'vitest';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { getAgriculturalModel } from '#/scene/scenery/agriculturalEquipment';
import { getSceneryModel } from '#/scene/scenery/sceneryGeometry';
import {
    FARM_DISPLAY_AREA,
    FARM_DISPLAY_TURN_RADIANS,
    FARM_DISPLAY_X,
    FARM_DISPLAY_Z,
} from '#/scenery/farmSupplyLayout';
import {
    isVehicleFootprintOverlapping,
    type VehicleFootprint,
} from '#/traffic/vehicles/vehicleFootprint';

const MACHINES = ['tractor', 'seeder', 'trailer', 'cultivator'] as const;

/** Returns the area that a machine covers in its place on the pad. */
function footprint(index: number): VehicleFootprint {
    const geometry = getAgriculturalModel(MACHINES[index]).levels[0];
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    if (bounds === null) throw new Error('Expected the machine bounds.');
    const offset: number = (bounds.min.x + bounds.max.x) / 2;

    return {
        // A turn about the y axis goes from x toward negative z.
        headingRadians: -FARM_DISPLAY_TURN_RADIANS,
        length: bounds.max.x - bounds.min.x,
        width: bounds.max.z - bounds.min.z,
        position: {
            x: FARM_DISPLAY_X + Math.cos(FARM_DISPLAY_TURN_RADIANS) * offset,
            z:
                FARM_DISPLAY_Z[index] -
                Math.sin(FARM_DISPLAY_TURN_RADIANS) * offset,
        },
    };
}

describe('Farm Supply site', () => {
    it('stands the machines in a row in their area without touching', () => {
        const places = MACHINES.map((_, index) => footprint(index));
        const { back, front, left, right } = FARM_DISPLAY_AREA;

        for (const [index, place] of places.entries()) {
            const { headingRadians, length, width, position } = place;
            const cos: number = Math.abs(Math.cos(headingRadians));
            const sin: number = Math.abs(Math.sin(headingRadians));
            const halfX: number = (length * cos + width * sin) / 2;
            const halfZ: number = (length * sin + width * cos) / 2;
            expect(position.x - halfX).toBeGreaterThan(left);
            expect(position.x + halfX).toBeLessThan(right);
            expect(position.z - halfZ).toBeGreaterThan(front);
            expect(position.z + halfZ).toBeLessThan(back);
            for (const other of places.slice(index + 1)) {
                expect(isVehicleFootprintOverlapping(place, other)).toBe(false);
            }
        }
    });

    it('fills the yard and keeps the way to the machines free', () => {
        const material = new MeshBasicMaterial({ side: DoubleSide });
        const mesh = new Mesh(
            getSceneryModel('hardware-store', 1).levels[0],
            material,
        );
        const heightAt = (x: number, z: number): number =>
            new Raycaster(
                new Vector3(x, 3, z),
                new Vector3(0, -1, 0),
            ).intersectObject(mesh)[0]?.point.y ?? 0;

        // Hay shed, round bales, sacks, and fuel tanks.
        expect(heightAt(3.15, 5.3)).toBeGreaterThan(0.6);
        expect(heightAt(3.1, 4.34)).toBeGreaterThan(0.3);
        expect(heightAt(1.2, 5.55)).toBeGreaterThan(0.3);
        expect(heightAt(-2.68, 5.17)).toBeGreaterThan(0.45);
        // From the side access past the back wall to the display.
        for (let x = -2; x <= 2.5; x += 0.25) {
            expect(heightAt(x, 3.75), `x ${x}`).toBeLessThan(0.05);
        }
        material.dispose();
    });
});
