import { describe, expect, it } from 'vitest';
import { resolveEmergencyVehicles } from '#/scenery/emergencyVehicles';
import {
    FIRE_STATION_BUILDING_X,
    FIRE_STATION_GATE_WIDTH,
    FIRE_STATION_GATES_X,
    FIRE_YARD_BOUNDS,
    LADDER_TRUCK_SPACE,
} from '#/scenery/fireStationLayout';
import { resolveParkingPlaces } from '#/scenery/parking';
import type { SceneryObject } from '#/scenery/scenery';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';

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

    describe('fire station', () => {
        const station: SceneryObject = {
            ...CENTER,
            kind: 'fire-station-complex',
            position: { x: 0, z: 0 },
        };
        const trucks = resolveEmergencyVehicles([station]);

        it('has two fire engines and a ladder truck that look to the street', () => {
            expect(trucks.map(({ vehicleTypeId }) => vehicleTypeId)).toEqual([
                'fire-engine',
                'fire-engine',
                'ladder-truck',
            ]);
            for (const { parkingPose, service, site } of trucks) {
                expect(Math.sin(parkingPose.headingRadians)).toBeCloseTo(-1);
                expect(service).toBe('fire');
                // They have no way to a call yet.
                expect(site).toBeNull();
            }
        });

        it('keeps the engines in the bays', () => {
            const { length, width } = VEHICLE_TYPES['fire-engine'];
            trucks.slice(0, 2).forEach(({ parkingPose }, index) => {
                const { x, z } = parkingPose.position;
                const gate: number =
                    FIRE_STATION_BUILDING_X + FIRE_STATION_GATES_X[index];

                expect(Math.abs(x - gate) + width / 2).toBeLessThan(
                    FIRE_STATION_GATE_WIDTH / 2,
                );
                expect(z - length / 2).toBeGreaterThan(FIRE_YARD_BOUNDS.back);
            });
        });

        it('keeps the ladder truck on the yard and off the way to the gates', () => {
            const { length, width } = VEHICLE_TYPES['ladder-truck'];
            const { x, z } = trucks[2].parkingPose.position;
            const wayEdge: number =
                FIRE_STATION_BUILDING_X +
                FIRE_STATION_GATES_X[1] +
                VEHICLE_TYPES['fire-engine'].width / 2;

            expect(length).toBeLessThan(LADDER_TRUCK_SPACE.depth);
            expect(width).toBeLessThan(LADDER_TRUCK_SPACE.width);
            expect(x - LADDER_TRUCK_SPACE.width / 2).toBeGreaterThan(wayEdge);
            expect(x + LADDER_TRUCK_SPACE.width / 2).toBeLessThan(
                FIRE_YARD_BOUNDS.right,
            );
            expect(z + LADDER_TRUCK_SPACE.depth / 2).toBeLessThan(
                FIRE_YARD_BOUNDS.back,
            );
        });
    });
});
