import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
    collectBrowserErrors,
    inspectTrafficSession,
    openCleanEditor,
    startAndObserveAutomaticTraffic,
} from './support/editor';

/** A lane change reversed within this time brought no benefit. */
const MINIMUM_LANE_USE_SECONDS: number = 5;
const SNAPSHOT_INTERVAL_MILLISECONDS: number = 250;
const REQUIRED_CAUSES: readonly E2ELaneChangeCause[] = [
    'mandatory-turn',
    'overtaking',
    'traffic-distribution',
];

const SCENARIOS = [
    {
        gameMode: 'Sandbox',
        file: 'lane-change-gameplay-sandbox.json',
        simulationSeconds: 110,
    },
    {
        gameMode: 'Morning Rush',
        file: 'lane-change-gameplay-morning-rush.json',
        simulationSeconds: 140,
    },
] as const;

for (const { gameMode, file, simulationSeconds } of SCENARIOS) {
    test(`${gameMode} traffic changes lanes for every cause in normal gameplay`, async ({
        page,
    }, testInfo) => {
        test.setTimeout(420_000);
        const browserErrors = collectBrowserErrors(page);
        await openCleanEditor(page);
        await importMap(page, file);
        if (gameMode === 'Morning Rush') {
            await expect(
                page.getByRole('button', { name: 'Restart scenario' }),
            ).toBeVisible();
        }
        const laneChangeToggle = page.getByRole('checkbox', {
            name: 'Autonomous lane changes (experimental)',
        });
        await expect(laneChangeToggle).not.toBeChecked();
        await laneChangeToggle.check();

        await startAndObserveAutomaticTraffic(page, testInfo, 'high');
        await expect(laneChangeToggle).toBeChecked();
        const destinationLaneIds: Map<string, string> = new Map();
        let sampleCount: number = 0;
        let snapshot: E2ETrafficSessionSnapshot;
        const deadline: number = Date.now() + 360_000;
        do {
            snapshot = await inspectTrafficSession(page);
            sampleCount += 1;
            expectNoSampledTrafficConflicts(snapshot);
            expectStableDestinations(snapshot, destinationLaneIds);
            await page.waitForTimeout(SNAPSHOT_INTERVAL_MILLISECONDS);
        } while (
            snapshot.simulationTimeSeconds < simulationSeconds &&
            Date.now() < deadline
        );

        const arrivals = snapshot.completedVehicles.map((vehicle) => ({
            ...vehicle,
            destinationLaneId: destinationLaneIds.get(vehicle.id) ?? null,
        }));
        const evidence = {
            activeVehicles: snapshot.activeVehicles.length,
            arrivals: arrivals.length,
            laneChanges: snapshot.laneChangeStatistics,
            sampleCount,
            scenarioDemand: snapshot.scenarioDemand,
            simulationTimeSeconds: snapshot.simulationTimeSeconds,
            spawnedVehicles: snapshot.spawnedVehicleIds.length,
        };
        await testInfo.attach('lane-change-evidence', {
            body: JSON.stringify(evidence, null, 2),
            contentType: 'application/json',
        });
        await testInfo.attach('lane-change-gameplay', {
            body: await page.screenshot(),
            contentType: 'image/png',
        });

        expect(snapshot.simulationTimeSeconds).toBeGreaterThanOrEqual(
            simulationSeconds,
        );
        for (const cause of REQUIRED_CAUSES) {
            expect(
                snapshot.laneChangeStatistics.countsByCause[cause].completed,
                `completed lane changes caused by ${cause}`,
            ).toBeGreaterThan(0);
        }
        expect(snapshot.laneChangeStatistics.countsByCause.manual).toEqual({
            requested: 0,
            completed: 0,
            cancelled: 0,
        });
        expect(
            findReversedLaneChanges(snapshot.laneChangeStatistics.records),
        ).toEqual([]);
        expect(arrivals.length).toBeGreaterThan(0);
        expect(
            arrivals.filter(
                (vehicle) => vehicle.pathId !== vehicle.destinationLaneId,
            ),
        ).toEqual([]);
        expect(browserErrors).toEqual([]);
    });
}

async function importMap(page: Page, file: string): Promise<void> {
    page.on('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Import and export' }).click();
    await page
        .getByLabel('Map file')
        .setInputFiles(
            fileURLToPath(new URL(`./fixtures/${file}`, import.meta.url)),
        );
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByRole('button', { name: 'Import and export' }).click();
}

/**
 * Finds lane changes that the same vehicle undid almost immediately, except for
 * the planned return after passing.
 */
function findReversedLaneChanges(
    records: E2ETrafficSessionSnapshot['laneChangeStatistics']['records'],
): readonly string[] {
    return records.flatMap((record, index) => {
        const next = records
            .slice(index + 1)
            .find((candidate) => candidate.vehicleId === record.vehicleId);
        return record.outcome === 'completed' &&
            record.finishedAtSeconds !== null &&
            next !== undefined &&
            next.cause !== 'overtaking-return' &&
            next.targetLaneId === record.sourceLaneId &&
            next.sourceLaneId === record.targetLaneId &&
            next.requestedAtSeconds - record.finishedAtSeconds <
                MINIMUM_LANE_USE_SECONDS
            ? [`${record.vehicleId}:${record.cause}:${next.cause}`]
            : [];
    });
}

function expectStableDestinations(
    snapshot: E2ETrafficSessionSnapshot,
    destinationLaneIds: Map<string, string>,
): void {
    for (const vehicle of snapshot.activeVehicles) {
        if (vehicle.destination === null) {
            throw new Error(`Vehicle ${vehicle.id} lost its destination.`);
        }
        const assigned: string | undefined = destinationLaneIds.get(vehicle.id);
        if (assigned === undefined) {
            destinationLaneIds.set(vehicle.id, vehicle.destination.laneId);
        } else {
            expect(vehicle.destination.laneId).toBe(assigned);
        }
    }
}

function expectNoSampledTrafficConflicts(
    snapshot: E2ETrafficSessionSnapshot,
): void {
    expect(
        snapshot.laneOccupancies.filter((occupancy) => !occupancy.success),
    ).toEqual([]);
    expect(snapshot.blockingDiagnostics.deadlockedVehicleIds).toEqual([]);
    expect(findOverlappingLaneOccupancies(snapshot)).toEqual([]);
    expect(findConflictingJunctionOccupancies(snapshot)).toEqual([]);
}

function findOverlappingLaneOccupancies(
    snapshot: E2ETrafficSessionSnapshot,
): readonly string[] {
    const overlapPairs: string[] = [];
    for (
        let firstIndex: number = 0;
        firstIndex < snapshot.laneOccupancies.length;
        firstIndex += 1
    ) {
        const firstResult = snapshot.laneOccupancies[firstIndex];
        if (firstResult?.success !== true) continue;
        for (
            let secondIndex: number = firstIndex + 1;
            secondIndex < snapshot.laneOccupancies.length;
            secondIndex += 1
        ) {
            const secondResult = snapshot.laneOccupancies[secondIndex];
            if (secondResult?.success !== true) continue;
            for (const first of firstResult.occupancies) {
                for (const second of secondResult.occupancies) {
                    if (
                        first.laneId === second.laneId &&
                        first.startDistance < second.endDistance &&
                        second.startDistance < first.endDistance
                    ) {
                        overlapPairs.push(
                            `${firstResult.vehicleId}:${secondResult.vehicleId}`,
                        );
                    }
                }
            }
        }
    }
    return overlapPairs;
}

function findConflictingJunctionOccupancies(
    snapshot: E2ETrafficSessionSnapshot,
): readonly string[] {
    const vehicleIdsByConnectionId: Map<string, string[]> = new Map();
    for (const vehicle of snapshot.activeVehicles) {
        if (vehicle.path?.kind !== 'connection') continue;
        const vehicleIds: string[] =
            vehicleIdsByConnectionId.get(vehicle.path.id) ?? [];
        vehicleIds.push(vehicle.id);
        vehicleIdsByConnectionId.set(vehicle.path.id, vehicleIds);
    }
    return snapshot.conflictingConnectionPairs.flatMap((pair) => {
        const firstVehicleIds: readonly string[] =
            vehicleIdsByConnectionId.get(pair.firstConnectionId) ?? [];
        const secondVehicleIds: readonly string[] =
            vehicleIdsByConnectionId.get(pair.secondConnectionId) ?? [];
        return firstVehicleIds.flatMap((firstId) =>
            secondVehicleIds.map(
                (secondId) => `${pair.nodeId}:${firstId}:${secondId}`,
            ),
        );
    });
}
