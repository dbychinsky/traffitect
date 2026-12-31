import { Vector3, type Box3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import {
    EMERGENCY_VEHICLE_MODELS,
    type EmergencyVehicleModel,
} from '#/scene/vehicles/models/emergencyVehicleModels';
import { VEHICLE_GROUND_Y } from '#/scene/vehicles/models/vehicleBodyGeometry';
import {
    FIRE_TRUCK_BODY_STYLES,
    type VehicleBodyStyleId,
} from '#/scene/vehicles/models/vehicleBodyStyles';
import {
    FIRE_STATION_GATE_WIDTH,
    LADDER_TRUCK_SPACE,
} from '#/scenery/fireStationLayout';
import {
    MEDICAL_CENTER_SPACE_DEPTH,
    MEDICAL_CENTER_SPACE_WIDTH,
} from '#/scenery/medicalCenterLayout';
import {
    POLICE_STATION_SPACE_DEPTH,
    POLICE_STATION_SPACE_WIDTH,
} from '#/scenery/policeStationLayout';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';

const LEVELS: readonly DetailLevel[] = [0, 1, 2];

/** A fire engine stands in a bay, which is longer than any truck. */
const BAY_DEPTH: number = 3;

describe.each([
    ['fire-engine', BAY_DEPTH, FIRE_STATION_GATE_WIDTH],
    ['ladder-truck', LADDER_TRUCK_SPACE.depth, LADDER_TRUCK_SPACE.width],
    ['ambulance', MEDICAL_CENTER_SPACE_DEPTH, MEDICAL_CENTER_SPACE_WIDTH],
    ['police-sedan', POLICE_STATION_SPACE_DEPTH, POLICE_STATION_SPACE_WIDTH],
    ['police-suv', POLICE_STATION_SPACE_DEPTH, POLICE_STATION_SPACE_WIDTH],
] as const)('%s model', (id, spaceDepth, spaceWidth) => {
    it.each(LEVELS)('fits its parking space at level %i', (level) => {
        const { max, min } = getBounds(getModel(id).createBody(level));

        expect(min.y).toBeCloseTo(VEHICLE_GROUND_Y);
        expect(Math.max(-min.x, max.x) * 2).toBeLessThan(spaceDepth);
        expect(Math.max(-min.z, max.z) * 2).toBeLessThan(spaceWidth);
        // The body stays inside the area that the simulation keeps free.
        expect(Math.max(-min.x, max.x) * 2).toBeLessThanOrEqual(
            VEHICLE_TYPES[id].length + 0.001,
        );
    });

    it('simplifies the details, but not the outline', () => {
        const bodies = LEVELS.map((level) => getModel(id).createBody(level));
        const [near, far, minimal] = bodies.map(
            ({ index }) => index?.count ?? 0,
        );
        const [size, , minimalSize] = bodies.map((body) =>
            getBounds(body).getSize(new Vector3()),
        );

        expect(far).toBeLessThan(near / 3);
        expect(minimal).toBeLessThan(far / 3);
        expect(minimalSize.distanceTo(size)).toBeLessThan(0.08);
    });

    it('has beacons above the roof on both sides', () => {
        const { left, right } = getModel(id).createBeacons();
        // The ladder lies between the beacons and above them.
        const roof: number =
            id === 'ladder-truck'
                ? VEHICLE_GROUND_Y +
                  Math.max(
                      ...FIRE_TRUCK_BODY_STYLES[id].sections.map(
                          ({ top }) => top,
                      ),
                  )
                : getBounds(getModel(id).createBody(2)).max.y;

        expect(getBounds(left).max.y).toBeGreaterThan(roof);
        expect(getBounds(left).min.z).toBeCloseTo(-getBounds(right).max.z);
    });
});

describe('ladder truck', () => {
    it('is taller than the fire engine and passes under a gate', () => {
        const [engine, ladder] = (['fire-engine', 'ladder-truck'] as const).map(
            (id) => {
                const height: number =
                    getBounds(getModel(id).createBody(0)).max.y -
                    VEHICLE_GROUND_Y;
                expect(height).toBeCloseTo(VEHICLE_TYPES[id].height, 1);

                return height;
            },
        );

        expect(ladder).toBeGreaterThan(engine + 0.08);
        expect(ladder).toBeLessThan(0.76);
    });
});

function getModel(id: VehicleBodyStyleId): EmergencyVehicleModel {
    const model = EMERGENCY_VEHICLE_MODELS[id];
    if (model === undefined) throw new Error('Expected an emergency vehicle.');

    return model;
}

function getBounds(geometry: BufferGeometry): Box3 {
    geometry.computeBoundingBox();
    if (geometry.boundingBox === null) throw new Error('Expected bounds.');

    return geometry.boundingBox;
}
