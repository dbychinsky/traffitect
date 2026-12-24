import { expect, test } from '@playwright/test';
import {
    constructRoad,
    inspectTrafficSession,
    openCleanEditor,
    readExportedNetwork,
    selectRoadTool,
    startAndObserveAutomaticTraffic,
} from './support/editor';

test('loads, edits and restarts North Village without losing Sandbox roads', async ({
    page,
}, testInfo) => {
    test.setTimeout(360_000);
    await openCleanEditor(page);
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -4, z: -6 },
        { x: 4, z: -6 },
        'two-lane',
        1,
    );
    const sandbox = await readExportedNetwork(page);

    page.once('dialog', (dialog) => void dialog.dismiss());
    await page.getByRole('button', { name: 'Load North Village' }).click();
    expect(await readExportedNetwork(page)).toEqual(sandbox);
    page.on('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Load North Village' }).click();
    await expect
        .poll(async () => (await readExportedNetwork(page)).segments.length)
        .toBe(16);
    const initial = await readExportedNetwork(page);
    const trafficStart = await startAndObserveAutomaticTraffic(page, testInfo);
    expect(trafficStart.scenarioDemand).not.toBeNull();
    await expect
        .poll(
            async () =>
                (await inspectTrafficSession(page)).scenarioDemand
                    ?.requestedTrips ?? 0,
            { timeout: 75_000 },
        )
        .toBeGreaterThanOrEqual(30);
    const demandSnapshot = await inspectTrafficSession(page);
    const scenarioDemand = demandSnapshot.scenarioDemand;
    expect(scenarioDemand).not.toBeNull();
    if (scenarioDemand === null) {
        throw new Error('North Village demand accounting is unavailable.');
    }

    const employmentBoundTrips: number = scenarioDemand.relationships
        .filter((relationship) =>
            [
                'residential-to-employment',
                'west-to-employment',
                'east-to-employment',
            ].includes(relationship.relationshipId),
        )
        .reduce(
            (total, relationship) => total + relationship.requestedTrips,
            0,
        );
    expect(
        employmentBoundTrips / scenarioDemand.requestedTrips,
    ).toBeGreaterThan(0.7);
    expect(
        scenarioDemand.relationships.find(
            (relationship) =>
                relationship.relationshipId === 'west-to-employment',
        )?.requestedTrips,
    ).toBeGreaterThan(0);
    expect(
        scenarioDemand.relationships.find(
            (relationship) =>
                relationship.relationshipId === 'east-to-employment',
        )?.requestedTrips,
    ).toBeGreaterThan(0);
    expect(scenarioDemand.spawnedTrips).toBeGreaterThan(0);
    await testInfo.attach('north-village-demand-measurement', {
        body: JSON.stringify(
            {
                elapsedSimulationSeconds: demandSnapshot.simulationTimeSeconds,
                demand: scenarioDemand,
            },
            null,
            2,
        ),
        contentType: 'application/json',
    });
    await page.screenshot({
        path: testInfo.outputPath('north-village-traffic.png'),
    });

    await page.getByRole('button', { name: 'Stop spawning' }).click();
    const stoppedDemand = (await inspectTrafficSession(page)).scenarioDemand;
    const requestedAtStop: number = stoppedDemand?.requestedTrips ?? 0;
    const spawnedAtStop: number = stoppedDemand?.spawnedTrips ?? 0;
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -4, z: 15 },
        { x: 4, z: 15 },
        'two-lane',
        17,
    );
    const afterRoadEdit = await inspectTrafficSession(page);
    expect(afterRoadEdit.scenarioDemand?.requestedTrips).toBe(requestedAtStop);
    expect(afterRoadEdit.scenarioDemand?.spawnedTrips).toBe(spawnedAtStop);
    expect(
        (afterRoadEdit.scenarioDemand?.completedTrips ?? 0) +
            afterRoadEdit.activeVehicles.length,
    ).toBe(spawnedAtStop);
    expect(new Set(afterRoadEdit.spawnedVehicleIds).size).toBe(
        afterRoadEdit.spawnedVehicleIds.length,
    );
    expect((await readExportedNetwork(page)).segments).toHaveLength(17);

    await expect
        .poll(
            async () => {
                const snapshot = await inspectTrafficSession(page);
                const demand = snapshot.scenarioDemand;

                return {
                    activeVehicleCount: snapshot.activeVehicles.length,
                    completedTrips: demand?.completedTrips ?? 0,
                    requestedTrips: demand?.requestedTrips ?? 0,
                };
            },
            { timeout: 180_000 },
        )
        .toEqual({
            activeVehicleCount: 0,
            completedTrips: spawnedAtStop,
            requestedTrips: requestedAtStop,
        });

    await page.getByRole('button', { name: 'Restart scenario' }).click();
    await expect.poll(() => readExportedNetwork(page)).toEqual(initial);
    await page.getByRole('button', { name: 'Return to Sandbox' }).click();
    await expect.poll(() => readExportedNetwork(page)).toEqual(sandbox);
});
