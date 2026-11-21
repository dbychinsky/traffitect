import { describe, expect, it } from 'vitest';
import {
    auditVehicleCollisionStep,
    createVehicleCollisionAudit,
    type VehicleCollisionAuditReport,
} from '#/traffic/vehicles/vehicleCollisionAudit';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';

describe('vehicle collision audit', () => {
    it('records positive-area overlap and ignores edge contact', () => {
        const overlappingVehicles: readonly Vehicle[] = [
            createVehicle('first', 0, 0),
            createVehicle('second', 0.2, 0),
        ];
        const touchingVehicles: readonly Vehicle[] = [
            createVehicle('first', 0, 0),
            createVehicle('second', 0.48, 0),
        ];

        const overlapReport: VehicleCollisionAuditReport =
            auditVehicleCollisionStep(
                createVehicleCollisionAudit(),
                overlappingVehicles,
                12,
            );
        const contactReport: VehicleCollisionAuditReport =
            auditVehicleCollisionStep(
                createVehicleCollisionAudit(),
                touchingVehicles,
                13,
            );

        expect(overlapReport.pairChecks).toBe(1);
        expect(overlapReport.physicalOverlapCount).toBe(1);
        expect(overlapReport.firstOverlap?.step).toBe(12);
        expect(overlapReport.firstOverlap?.penetrationDepth).toBeGreaterThan(0);
        expect(contactReport.physicalOverlapCount).toBe(0);
        expect(contactReport.firstOverlap).toBeNull();
    });
});

function createVehicle(id: string, x: number, z: number): Vehicle {
    return {
        comfortableBrakingDeceleration: 3.5,
        desiredSpeed: 2,
        headingRadians: 0,
        id,
        length: 0.48,
        maximumAcceleration: 1.2,
        minimumFollowingGap: 0.4,
        movementState: 'running',
        path: { id: 'road:forward:0', kind: 'lane' },
        position: { x, z },
        progress: 0,
        speed: 2,
        vehicleTypeId: 'hatchback',
        width: 0.28,
    };
}
