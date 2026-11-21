import type { Vehicle, VehicleId } from '#/traffic/vehicles/vehicleModel';
import {
    createVehicleFootprint,
    getVehicleFootprintPenetrationDepth,
    type VehicleFootprint,
} from '#/traffic/vehicles/vehicleFootprint';

/**
 * Contains one positive-area overlap found during a deterministic audit.
 */
export interface VehicleCollisionOverlap {
    readonly firstFootprint: VehicleFootprint;
    readonly firstPath: Vehicle['path'];
    readonly firstVehicleId: VehicleId;
    readonly penetrationDepth: number;
    readonly secondFootprint: VehicleFootprint;
    readonly secondPath: Vehicle['path'];
    readonly secondVehicleId: VehicleId;
    readonly step: number;
}

/**
 * Summarizes fixed-step or interpolated vehicle collision audit results.
 */
export interface VehicleCollisionAuditReport {
    readonly firstOverlap: VehicleCollisionOverlap | null;
    readonly pairChecks: number;
    readonly physicalOverlapCount: number;
    readonly stepsInspected: number;
}

/**
 * Creates an empty deterministic vehicle collision audit report.
 */
export function createVehicleCollisionAudit(): VehicleCollisionAuditReport {
    return {
        firstOverlap: null,
        pairChecks: 0,
        physicalOverlapCount: 0,
        stepsInspected: 0,
    };
}

/**
 * Adds one simulation snapshot to a vehicle collision audit report.
 */
export function auditVehicleCollisionStep(
    report: VehicleCollisionAuditReport,
    vehicles: readonly Vehicle[],
    step: number,
): VehicleCollisionAuditReport {
    let physicalOverlapCount: number = 0;
    let firstOverlap: VehicleCollisionOverlap | null = null;
    const footprints: readonly (VehicleFootprint | null)[] = vehicles.map(
        (vehicle) => createVehicleFootprint(vehicle),
    );

    for (
        let firstIndex: number = 0;
        firstIndex < vehicles.length;
        firstIndex += 1
    ) {
        const firstFootprint: VehicleFootprint | null = footprints[firstIndex];

        if (firstFootprint === null) {
            continue;
        }

        for (
            let secondIndex: number = firstIndex + 1;
            secondIndex < vehicles.length;
            secondIndex += 1
        ) {
            const secondFootprint: VehicleFootprint | null =
                footprints[secondIndex];

            if (secondFootprint === null) {
                continue;
            }

            const penetrationDepth: number =
                getVehicleFootprintPenetrationDepth(
                    firstFootprint,
                    secondFootprint,
                );

            if (penetrationDepth <= 0) {
                continue;
            }

            physicalOverlapCount += 1;
            firstOverlap ??= {
                firstFootprint,
                firstPath: vehicles[firstIndex].path,
                firstVehicleId: vehicles[firstIndex].id,
                penetrationDepth,
                secondFootprint,
                secondPath: vehicles[secondIndex].path,
                secondVehicleId: vehicles[secondIndex].id,
                step,
            };
        }
    }

    return {
        firstOverlap: report.firstOverlap ?? firstOverlap,
        pairChecks:
            report.pairChecks +
            (vehicles.length * Math.max(vehicles.length - 1, 0)) / 2,
        physicalOverlapCount:
            report.physicalOverlapCount + physicalOverlapCount,
        stepsInspected: report.stepsInspected + 1,
    };
}
