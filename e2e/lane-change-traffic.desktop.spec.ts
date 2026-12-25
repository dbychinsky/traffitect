import { expect, test, type Page, type TestInfo } from '@playwright/test';

const VEHICLE_COUNTS: Readonly<Record<string, number>> = {
    single: 1,
    'safe-gap': 5,
    'occupied-target': 2,
    'fast-follower': 2,
    'slow-leader': 2,
    'gap-closes': 2,
    competing: 2,
    simultaneous: 2,
    'marking-dashed': 1,
    'marking-solid': 1,
    'marking-revalidate': 1,
    'mandatory-left': 1,
    'mandatory-right': 1,
    'mandatory-left-occupied': 4,
    'overtake-slow-leader': 2,
    'overtake-blocked': 3,
    'overtake-solid-divider': 2,
    'overtake-stopped-leader': 2,
    'overtake-mandatory-priority': 2,
    'traffic-queue-avoidance': 3,
    'traffic-stopped-subject-queue-avoidance': 3,
    'traffic-no-benefit': 2,
    'traffic-turn-only-lane': 3,
};

test.describe('lane change traffic presets', () => {
    test('keeps the single-vehicle fixture as the default', async ({
        page,
    }) => {
        await page.goto('/dev/lane-change');
        await expect(page.locator('canvas')).toBeVisible();
        await expect(page.getByLabel('Traffic preset')).toHaveValue('single');
        await expect(page.getByLabel('Scenario')).toBeEnabled();
        await expect(
            page.getByRole('button', { name: 'Pause', exact: true }),
        ).toBeVisible();
        await expect(page.getByTestId('vehicle-count')).toHaveText('1');
        await expectRendered(page, 1);
        await expect(page.getByTestId('reservations')).toHaveText('None');
    });

    for (const [preset, count] of Object.entries(VEHICLE_COUNTS).filter(
        ([preset]) => preset !== 'single',
    )) {
        test(`renders every vehicle of the ${preset} preset`, async ({
            page,
        }) => {
            await openPreset(
                page,
                preset,
                preset !== 'traffic-stopped-subject-queue-avoidance',
            );
            await expect(page.getByTestId('vehicle-count')).toHaveText(
                String(count),
            );
            await expectRendered(page, count);
            await expect(page.locator('canvas')).toHaveAttribute(
                'data-controlled-vehicle',
                /.+/,
            );
        });
    }

    test('passes a slow leader and returns to the right lane', async ({
        page,
    }, testInfo) => {
        test.setTimeout(60_000);
        await openPreset(page, 'overtake-slow-leader');
        await capture(page, testInfo, 'overtake-start');
        await resume(page);
        await expect
            .poll(() => page.getByTestId('current-lane').textContent(), {
                timeout: 30_000,
            })
            .toBe('1');
        await expect(page.getByTestId('overtaking-phase')).toHaveText(
            'passing',
        );
        await capture(page, testInfo, 'overtake-left');
        await expect
            .poll(() => page.getByTestId('current-lane').textContent(), {
                timeout: 30_000,
            })
            .toBe('0');
        await expect(page.getByTestId('overtaking-phase')).toHaveText(
            'cooldown',
        );
        await capture(page, testInfo, 'overtake-returned');
    });

    test('keeps the original lane when the passing gap is blocked', async ({
        page,
    }) => {
        await openPreset(page, 'overtake-blocked');
        await resume(page);
        await expect(page.getByTestId('rejection')).toHaveText(
            'unsafe-target-leader',
        );
        await expect(page.getByTestId('current-lane')).toHaveText('0');
    });

    test('gives mandatory turn preparation priority over discretionary passing', async ({
        page,
    }) => {
        await openPreset(page, 'overtake-mandatory-priority');
        await resume(page);
        await expect
            .poll(() => page.getByTestId('current-lane').textContent(), {
                timeout: 30_000,
            })
            .toBe('3');
        await expect(page.getByTestId('overtaking-phase')).toHaveText('idle');
    });

    test('moves around a queue when the adjacent lane has a clear time benefit', async ({
        page,
    }) => {
        await openPreset(page, 'traffic-queue-avoidance');
        await resume(page);
        await expect
            .poll(() => page.getByTestId('current-lane').textContent(), {
                timeout: 15_000,
            })
            .toBe('1');
    });

    test('moves a stopped vehicle around a queue when the source gap is safe', async ({
        page,
    }) => {
        await openPreset(
            page,
            'traffic-stopped-subject-queue-avoidance',
            false,
        );
        await expect(page.getByTestId('speed')).toHaveText('0.00');
        const startingLane: string | null = await page
            .getByTestId('current-lane')
            .textContent();
        await resume(page);
        await expect
            .poll(() => page.getByTestId('current-lane').textContent(), {
                timeout: 15_000,
            })
            .not.toBe(startingLane);
    });

    test('does not make a discretionary change without a meaningful benefit', async ({
        page,
    }) => {
        await openPreset(page, 'traffic-no-benefit');
        await resume(page);
        await expect(page.getByTestId('current-lane')).toHaveText('2');
        await expect
            .poll(() => page.getByTestId('current-lane').textContent(), {
                timeout: 5_000,
            })
            .toBe('2');
    });

    test('does not bypass a queue using a lane reserved for another turn', async ({
        page,
    }) => {
        await openPreset(page, 'traffic-turn-only-lane');
        await resume(page);
        await expect(page.getByTestId('current-lane')).toHaveText('0');
        await expect
            .poll(() => page.getByTestId('current-lane').textContent(), {
                timeout: 5_000,
            })
            .toBe('0');
    });

    test('starts paused and highlights the selected controlled vehicle', async ({
        page,
    }) => {
        await openPreset(page, 'competing');
        await expect(page.getByLabel('Scenario')).toBeDisabled();
        await expect(page.getByTestId('speed')).toHaveText('0.00');
        await expect(page.locator('canvas')).toHaveAttribute(
            'data-controlled-vehicle',
            'A',
        );
        await page.getByLabel('Controlled vehicle').selectOption('B');
        await expect(page.locator('canvas')).toHaveAttribute(
            'data-controlled-vehicle',
            'B',
        );
        await expect(page.getByTestId('vehicle-B')).toContainText(
            '(controlled)',
        );
        await expect(page.getByTestId('current-lane')).toHaveText('1');
    });

    test('completes a safe lane change with surrounding traffic', async ({
        page,
    }, testInfo) => {
        await openPreset(page, 'safe-gap');
        await capture(page, testInfo, 'safe-gap-initial');
        await requestLeft(page);
        await expect(page.getByTestId('maneuver-phase')).toHaveText(
            'signaling',
        );
        await expect(page.getByTestId('turn-signal')).toHaveText('left');
        await expect(page.getByTestId('reservations')).toContainText(
            'A: lanes 0-1 (signaling)',
        );
        await expect(page.getByTestId('rejection')).toHaveText('None');
        await resume(page);
        await expect(page.getByTestId('maneuver-phase')).toHaveText(
            'executing',
        );
        await capture(page, testInfo, 'safe-gap-executing');
        await expectManeuverFinished(page);
        await expect(page.getByTestId('current-lane')).toHaveText('1');
        await expect(page.getByTestId('rejection')).toHaveText('None');
        await expect(page.getByTestId('reservations')).toHaveText('None');
        await expect(page.getByTestId('vehicle-count')).toHaveText('5');
        for (const id of ['B', 'C', 'D', 'E']) {
            await expect(page.getByTestId(`vehicle-${id}`)).not.toContainText(
                ' 0.00 m/s',
            );
        }
    });

    test('rejects an unsafe lane change with a reason', async ({
        page,
    }, testInfo) => {
        for (const [preset, reason] of [
            ['occupied-target', 'unsafe-target-leader'],
            ['fast-follower', 'unsafe-target-follower'],
        ] as const) {
            await openPreset(page, preset);
            await requestLeft(page);
            await expect(page.getByTestId('rejection')).toHaveText(reason);
            await expect(page.getByTestId('maneuver-phase')).toHaveText('idle');
            await expect(page.getByTestId('reservations')).toHaveText('None');
            await expect(page.getByTestId('turn-signal')).not.toHaveText(
                'left',
            );
            await expect(page.getByTestId('current-lane')).toHaveText('0');
            await capture(page, testInfo, `${preset}-rejected`);
        }
    });

    test('accepts a lane change behind a slow vehicle', async ({ page }) => {
        await openPreset(page, 'slow-leader');
        await requestLeft(page);
        await expect(page.getByTestId('rejection')).toHaveText('None');
        await resume(page);
        await expect
            .poll(() => page.getByTestId('current-lane').textContent(), {
                timeout: 15_000,
            })
            .toBe('1');
        await expectManeuverFinished(page);
    });

    test('shows a rejection that happens after the request was accepted', async ({
        page,
    }, testInfo) => {
        await openPreset(page, 'gap-closes');
        await requestLeft(page);
        await expect(page.getByTestId('maneuver-phase')).toHaveText(
            'signaling',
        );
        await expect(page.getByTestId('rejection')).toHaveText('None');
        await expect(page.getByTestId('reservations')).toContainText('A:');
        await capture(page, testInfo, 'gap-closes-signaling');
        await resume(page);
        await expect(page.getByTestId('rejection')).toHaveText(
            'unsafe-target-follower',
        );
        await expect(page.getByTestId('maneuver-phase')).toHaveText('idle');
        await expect(page.getByTestId('reservations')).toHaveText('None');
        await expect(page.getByTestId('current-lane')).toHaveText('0');
        await expect(page.getByTestId('turn-signal')).not.toHaveText('left');
        await capture(page, testInfo, 'gap-closes-rejected');
    });

    test('rejects a conflicting request while the first reservation is held', async ({
        page,
    }, testInfo) => {
        await openPreset(page, 'competing');
        await requestLeft(page);
        await expect(page.getByTestId('reservations')).toContainText('A:');

        await page.getByLabel('Controlled vehicle').selectOption('B');
        await requestLeft(page);
        await expect(page.getByTestId('rejection')).toHaveText('lane-reserved');
        await expect(page.getByTestId('maneuver-phase')).toHaveText('idle');
        await expect(page.getByTestId('reservations')).not.toContainText('B:');
        await capture(page, testInfo, 'competing-conflict');

        await resume(page);
        await page.getByLabel('Controlled vehicle').selectOption('A');
        await expectManeuverFinished(page);
        await expect(page.getByTestId('reservations')).toHaveText('None');
        await page.getByLabel('Controlled vehicle').selectOption('B');
        await requestLeft(page);
        await expect(page.getByTestId('rejection')).toHaveText('None');
        await expectManeuverFinished(page);
        await expect(page.getByTestId('current-lane')).toHaveText('2');
    });

    test('runs two independent maneuvers simultaneously', async ({
        page,
    }, testInfo) => {
        await openPreset(page, 'simultaneous');
        await requestLeft(page);
        await page.getByLabel('Controlled vehicle').selectOption('B');
        await requestLeft(page);
        await expect(page.getByTestId('rejection')).toHaveText('None');
        await expect(page.getByTestId('reservations')).toContainText(
            'A: lanes 0-1',
        );
        await expect(page.getByTestId('reservations')).toContainText(
            'B: lanes 2-3',
        );
        await resume(page);
        await expect(page.getByTestId('vehicle-A')).toContainText('executing');
        await expect(page.getByTestId('vehicle-B')).toContainText('executing');
        await capture(page, testInfo, 'simultaneous-executing');
        await expect(page.getByTestId('reservations')).toHaveText('None', {
            timeout: 15_000,
        });
        await expect(page.getByTestId('vehicle-A')).toContainText('lane 1');
        await expect(page.getByTestId('vehicle-B')).toContainText('lane 3');
    });

    test('pauses, cancels, resets and repeats requests', async ({ page }) => {
        await openPreset(page, 'safe-gap');
        await requestLeft(page);
        await page.getByRole('button', { name: 'Cancel lane change' }).click();
        await expect(page.getByTestId('maneuver-phase')).toHaveText('idle');
        await expect(page.getByTestId('reservations')).toHaveText('None');

        await requestLeft(page);
        await resume(page);
        await expectManeuverFinished(page);
        await expect(page.getByTestId('current-lane')).toHaveText('1');

        await page.getByRole('button', { name: 'Pause', exact: true }).click();
        await expect(page.getByTestId('speed')).toHaveText('0.00');
        const stopped = await page.getByTestId('position').textContent();
        await page.waitForTimeout(400);
        await expect(page.getByTestId('position')).toHaveText(stopped ?? '');

        await page.getByRole('button', { name: 'Reset', exact: true }).click();
        await expect(
            page.getByRole('button', { name: 'Resume', exact: true }),
        ).toBeVisible();
        await expect(page.getByTestId('current-lane')).toHaveText('0');
        await expect(page.getByTestId('vehicle-count')).toHaveText('5');
        await expect(page.getByTestId('reservations')).toHaveText('None');
        await expectRendered(page, 5);

        await requestLeft(page);
        await resume(page);
        await expectManeuverFinished(page);
        await expect(page.getByTestId('current-lane')).toHaveText('1');
        await expect(page.getByTestId('rejection')).toHaveText('None');
    });

    test('displays the rebuilt trajectory and clears cancelled and rejected paths', async ({
        page,
    }) => {
        await openPreset(page, 'safe-gap');
        await page.getByLabel('Show trajectory').check();
        await requestLeft(page);
        const canvas = page.locator('canvas');
        await expect(canvas).not.toHaveAttribute(
            'data-lane-change-trajectories',
            '[]',
        );
        const signaling = await canvas.getAttribute(
            'data-lane-change-trajectories',
        );
        await page.getByRole('button', { name: 'Cancel lane change' }).click();
        await expect(canvas).toHaveAttribute(
            'data-lane-change-trajectories',
            '[]',
        );
        await requestLeft(page);
        await resume(page);
        await expect(page.getByTestId('maneuver-phase')).toHaveText(
            'executing',
        );
        await expect(canvas).not.toHaveAttribute(
            'data-lane-change-trajectories',
            signaling ?? '',
        );
        const executing = await canvas.getAttribute(
            'data-lane-change-trajectories',
        );
        await expectManeuverFinished(page);
        await expect(canvas).toHaveAttribute(
            'data-lane-change-trajectories',
            executing ?? '',
        );
        await page.getByRole('button', { name: 'Reset', exact: true }).click();
        await expect(canvas).toHaveAttribute(
            'data-lane-change-trajectories',
            '[]',
        );

        await openPreset(page, 'gap-closes');
        await page.getByLabel('Show trajectory').check();
        await requestLeft(page);
        await expect(canvas).not.toHaveAttribute(
            'data-lane-change-trajectories',
            '[]',
        );
        await resume(page);
        await expect(page.getByTestId('rejection')).toHaveText(
            'unsafe-target-follower',
        );
        await expect(canvas).toHaveAttribute(
            'data-lane-change-trajectories',
            '[]',
        );
    });

    test('renders marking presets and revalidates the full crossing', async ({
        page,
    }, testInfo) => {
        await openPreset(page, 'marking-dashed');
        await expect(page.locator('canvas')).not.toHaveAttribute(
            'data-rendered-marking-colors',
            '0',
        );
        await requestLeft(page);
        await expect(page.getByTestId('maneuver-phase')).toHaveText(
            'signaling',
        );
        await capture(page, testInfo, 'marking-dashed');
        await resume(page);
        await expect(page.getByTestId('maneuver-phase')).toHaveText(
            'executing',
        );
        await capture(page, testInfo, 'marking-dashed-executing');
        await expectManeuverFinished(page);

        await openPreset(page, 'marking-solid');
        await expect(page.locator('canvas')).not.toHaveAttribute(
            'data-rendered-marking-colors',
            '0',
        );
        await requestLeft(page);
        await expect(page.getByTestId('rejection')).toHaveText(
            'prohibited-marking',
        );
        await capture(page, testInfo, 'marking-solid');

        await openPreset(page, 'marking-revalidate');
        await requestLeft(page);
        await expect(page.getByTestId('maneuver-phase')).toHaveText(
            'signaling',
        );
        await resume(page);
        await expect(page.getByTestId('rejection')).toHaveText(
            'prohibited-marking',
        );
        await expect(page.getByTestId('reservations')).toHaveText('None');
        await capture(page, testInfo, 'marking-revalidated');
    });
});

async function openPreset(
    page: Page,
    preset: string,
    shouldEnableManualLaneChange: boolean = true,
): Promise<void> {
    await page.goto('/dev/lane-change');
    await expect(page.locator('canvas')).toBeVisible();
    await page.getByLabel('Traffic preset').selectOption(preset);
    await expect(
        page.getByRole('button', { name: 'Resume', exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId('maneuver-phase')).toHaveText('idle');
    if (shouldEnableManualLaneChange) {
        const changeButton =
            preset === 'mandatory-right'
                ? page.getByRole('button', { name: 'Change lane right' })
                : page.getByRole('button', { name: 'Change lane left' });
        await expect(changeButton).toBeEnabled();
    }
}

async function requestLeft(page: Page): Promise<void> {
    const button = page.getByRole('button', { name: 'Change lane left' });
    await expect(button).toBeEnabled();
    await button.click();
}

async function resume(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
}

async function expectManeuverFinished(page: Page): Promise<void> {
    await expect(page.getByTestId('maneuver-phase')).toHaveText('idle', {
        timeout: 15_000,
    });
    await expect(page.getByTestId('rejection')).toHaveText('None');
}

async function expectRendered(page: Page, count: number): Promise<void> {
    await expect(page.locator('canvas')).toHaveAttribute(
        'data-rendered-vehicles',
        String(count),
    );
}

async function capture(
    page: Page,
    testInfo: TestInfo,
    name: string,
): Promise<void> {
    await page.waitForTimeout(200);
    const path = testInfo.outputPath(`${name}.png`);
    await page.screenshot({ path });
    await testInfo.attach(name, { contentType: 'image/png', path });
}
