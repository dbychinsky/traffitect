import { describe, expect, it } from 'vitest';
import { resolveEmergencyVehicles } from '#/scenery/emergencyVehicles';
import { resolveParkingPlaces } from '#/scenery/parking';
import type { SceneryObject } from '#/scenery/scenery';

const CENTER: SceneryObject = {
    id: 'center',
    kind: 'medical-center',
    position: { x: 10, z: 20 },
    rotationRadians: 0,
    variant: 0,
};
const APRON: SceneryObject = {
    id: 'apron',
    kind: 'station-apron',
    position: { x: 12.35, z: 16.45 },
    rotationRadians: 0,
    variant: 1,
};

describe('emergency vehicles', () => {
    it('gives every reserved space its own ambulance', () => {
        const ambulances = resolveEmergencyVehicles([CENTER, APRON]);

        expect(ambulances.map(({ id }) => id)).toEqual([
            'center-ambulance-1',
            'center-ambulance-2',
        ]);
        for (const { baseId, parkingPose } of ambulances) {
            expect(baseId).toBe('center');
            // The building stands on the negative side of the aisle.
            expect(Math.cos(parkingPose.headingRadians)).toBeCloseTo(-1);
        }
    });

    it('never shares a space with a visitor', () => {
        const place = resolveParkingPlaces([CENTER, APRON]).get('center');
        const visitors = place?.spaces.map(({ pose }) => pose.position) ?? [];

        expect(visitors).toHaveLength(13);
        for (const { parkingPose } of resolveEmergencyVehicles([
            CENTER,
            APRON,
        ])) {
            for (const { x, z } of visitors) {
                expect(
                    Math.hypot(
                        x - parkingPose.position.x,
                        z - parkingPose.position.z,
                    ),
                ).toBeGreaterThan(0.5);
            }
        }
    });

    it('turns with the medical center', () => {
        const [turned] = resolveEmergencyVehicles([
            { ...CENTER, rotationRadians: Math.PI },
        ]);

        expect(Math.cos(turned.parkingPose.headingRadians)).toBeCloseTo(1);
        expect(turned.parkingPose.position.x).toBeLessThan(CENTER.position.x);
    });

    it('needs a base', () => {
        expect(resolveEmergencyVehicles([APRON])).toEqual([]);
    });

    it('gives a police station two kinds of patrol cars', () => {
        const station: SceneryObject = { ...CENTER, kind: 'police-station' };
        const cars = resolveEmergencyVehicles([station, APRON]);

        expect(cars.map(({ vehicleTypeId }) => vehicleTypeId)).toEqual([
            'police-suv',
            'police-sedan',
            'police-suv',
            'police-sedan',
        ]);
        expect(cars.every(({ service }) => service === 'police')).toBe(true);
    });
});
