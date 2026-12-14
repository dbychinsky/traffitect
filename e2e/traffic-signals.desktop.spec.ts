import { expect, test } from '@playwright/test';
import {
    collectBrowserErrors,
    constructRoad,
    inspectRoadNetwork,
    inspectTrafficSession,
    openCleanEditor,
    readExportedNetwork,
    selectRoadTool,
    startAndObserveAutomaticTraffic,
    worldToCanvasPoint,
    type BrowserError,
} from './support/editor';

test('A22a installs conventional signals on an editor-built four-way intersection', async ({
    page,
}, testInfo) => {
    test.setTimeout(120_000);
    const errors: BrowserError[] = collectBrowserErrors(page);
    await openCleanEditor(page);
    await selectRoadTool(page, 'Two-lane road');
    await constructRoad(
        page,
        testInfo,
        { x: -8, z: 0 },
        { x: 8, z: 0 },
        'two-lane',
        1,
    );
    await constructRoad(
        page,
        testInfo,
        { x: 0, z: -8 },
        { x: 0, z: 8 },
        'two-lane',
        4,
    );
    await page.mouse.wheel(0, -500);
    await page.waitForTimeout(300);
    await page.screenshot({
        path: 'docs/features/screenshots/traffic-sign-scale/before-signalized-four-way.png',
    });
    await page.mouse.move(640, 360);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(640, 100, { steps: 10 });
    await page.mouse.up({ button: 'middle' });
    await page.waitForTimeout(300);
    await page.screenshot({
        path: 'docs/features/screenshots/traffic-sign-scale/before-signalized-four-way-top-down.png',
    });
    await page.mouse.move(640, 100);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(640, 360, { steps: 10 });
    await page.mouse.up({ button: 'middle' });
    await page.waitForTimeout(300);

    await page.getByRole('button', { name: 'Junctions', exact: true }).click();
    const center = await worldToCanvasPoint(page, { x: 0, z: 0 });
    await page.mouse.click(center.x, center.y);
    await page
        .getByRole('button', { name: 'Traffic Lights', exact: true })
        .click();
    await page.getByRole('button', { name: 'Install traffic lights' }).click();
    await page.getByRole('button', { name: 'Roads', exact: true }).click();
    await page.screenshot({
        path: 'docs/features/screenshots/traffic-sign-scale/after-signalized-four-way.png',
    });
    await page.mouse.move(640, 360);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(640, 100, { steps: 10 });
    await page.mouse.up({ button: 'middle' });
    await page.waitForTimeout(300);
    await page.screenshot({
        path: 'docs/features/screenshots/traffic-sign-scale/after-signalized-four-way-top-down.png',
    });
    await page.getByRole('button', { name: 'Junctions', exact: true }).click();
    await page.mouse.click(center.x, center.y);

    const controller = (await readExportedNetwork(page))
        .trafficSignalControllers?.[0];
    expect(controller).toBeDefined();
    if (controller === undefined)
        throw new Error('Expected installed controller.');
    expect(controller.phases).toHaveLength(2);
    expect(controller.phases.map((phase) => phase.greenSeconds)).toEqual([
        18, 18,
    ]);
    expect(controller.yellowSeconds + controller.allRedSeconds).toBe(4);
    const graph = await inspectRoadNetwork(page);
    const movements = graph.connections.filter(
        (connection) => connection.nodeId === controller.nodeId,
    );
    expect(controller.movementPermissions).toHaveLength(movements.length);
    for (const movement of movements) {
        expect(
            controller.movementPermissions?.find(
                (permission) => permission.connectionId === movement.id,
            )?.kind,
        ).toBe(movement.movement === 'left' ? 'permissive' : 'protected');
    }

    await startAndObserveAutomaticTraffic(page, testInfo);
    const settings = page.getByRole('region', { name: 'Traffic Lights' });
    await expect(settings).toContainText('green', { timeout: 10_000 });
    await expect(settings).toContainText('yellow', { timeout: 30_000 });
    await expect(settings).toContainText('all-red', { timeout: 10_000 });
    await expect(settings).toContainText('green', { timeout: 10_000 });
    await expect
        .poll(
            async () =>
                (await inspectTrafficSession(page)).junctionMetrics
                    .totalJunctionAdmissions,
            { timeout: 45_000 },
        )
        .toBeGreaterThan(0);
    expect(errors).toEqual([]);
});
