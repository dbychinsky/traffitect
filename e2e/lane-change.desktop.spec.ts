import { expect, test, type Page } from '@playwright/test';

test.describe('lane change visual fixture', () => {
    for (const scenario of ['straight', 'curved'] as const) {
        test(`executes both directions on the ${scenario} road`, async ({
            page,
        }) => {
            test.setTimeout(60_000);
            await page.goto('/dev/lane-change');
            await page.getByLabel('Scenario').selectOption(scenario);
            await expect(page.locator('canvas')).toBeVisible();
            await expect(page.getByLabel('Show trajectory')).not.toBeChecked();
            await page
                .getByRole('button', { name: 'Reset', exact: true })
                .click();
            const originalLane = await page
                .getByTestId('current-lane')
                .textContent();
            await expect(
                page.getByRole('button', { name: 'Change lane right' }),
            ).toBeDisabled();
            await expect(
                page.getByRole('button', { name: 'Change lane left' }),
            ).not.toBeDisabled();
            await exerciseManeuver(page, 'left', true);
            const changedLane = await page
                .getByTestId('current-lane')
                .textContent();
            expect(changedLane).not.toBe(originalLane);
            await exerciseManeuver(page, 'right', false);
            await expect(page.getByTestId('current-lane')).toHaveText(
                originalLane ?? '',
            );
            await page
                .getByRole('button', { name: 'Reset', exact: true })
                .click();
            await expect(page.getByTestId('current-lane')).toHaveText(
                originalLane ?? '',
            );
            await expect(page.getByTestId('progress')).toHaveText('Idle');
            await expect(page.getByTestId('rejection')).toHaveText('None');
        });
    }
});

test('performs three consecutive lane changes in each direction', async ({
    page,
}) => {
    test.setTimeout(60_000);
    await page.goto('/dev/lane-change');
    await page.getByLabel('Scenario').selectOption('one-way-four-lane');
    await expect(page.locator('canvas')).toBeVisible();
    await expect(page.getByTestId('current-lane')).toHaveText('0');

    for (const maneuver of [
        { direction: 'left', laneIndex: '1' },
        { direction: 'left', laneIndex: '2' },
        { direction: 'left', laneIndex: '3' },
        { direction: 'right', laneIndex: '2' },
        { direction: 'right', laneIndex: '1' },
        { direction: 'right', laneIndex: '0' },
    ] as const) {
        await page
            .getByRole('button', { name: `Change lane ${maneuver.direction}` })
            .click();
        await expect(page.getByTestId('maneuver-phase')).toHaveText(
            'signaling',
        );
        await expect(page.getByTestId('turn-signal')).toHaveText(
            maneuver.direction,
        );
        await expect(page.getByTestId('progress')).toHaveText('Signaling');
        await expect(page.getByTestId('duration')).not.toHaveText('Idle');
        await expect(
            page.getByRole('button', { name: 'Change lane left' }),
        ).toBeDisabled();
        await expect(
            page.getByRole('button', { name: 'Change lane right' }),
        ).toBeDisabled();
        await expect(page.getByTestId('progress')).not.toHaveText('Idle');
        await expect(page.getByTestId('duration')).toHaveText(/^\d+\.\d{2} s$/);
        await expect(page.getByTestId('maneuver-phase')).toHaveText(
            'executing',
        );
        await expect(page.getByTestId('turn-signal')).toHaveText(
            maneuver.direction,
        );
        await expect
            .poll(async () => page.getByTestId('progress').textContent())
            .toBe('Idle');
        await expect(page.getByTestId('current-lane')).toHaveText(
            maneuver.laneIndex,
        );
    }

    await expect(page.getByTestId('target-lane')).toHaveText('None');
    await expect(page.getByTestId('maneuver-phase')).toHaveText('idle');
    await expect(page.getByTestId('rejection')).toHaveText('None');
});

test('cancels the signal lead and restores the route indicator', async ({
    page,
}) => {
    await page.goto('/dev/lane-change');
    await expect(page.locator('canvas')).toBeVisible();
    const routeIndicator =
        (await page.getByTestId('turn-signal').textContent()) ?? 'Off';
    await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        buttons
            .find((button) => button.textContent === 'Change lane left')
            ?.click();
        buttons.find((button) => button.textContent === 'Pause')?.click();
    });
    await expect(page.getByTestId('turn-signal')).toHaveText('left');
    await expect(page.getByTestId('maneuver-phase')).toHaveText('signaling');
    await page.getByRole('button', { name: 'Cancel lane change' }).click();
    await expect(page.getByTestId('maneuver-phase')).toHaveText('idle');
    await expect(page.getByTestId('turn-signal')).toHaveText(routeIndicator);
    await expect(page.getByTestId('progress')).toHaveText('Idle');

    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        buttons
            .find((button) => button.textContent === 'Change lane left')
            ?.click();
        buttons.find((button) => button.textContent === 'Pause')?.click();
    });
    await expect(page.getByTestId('turn-signal')).toHaveText('left');
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.getByTestId('maneuver-phase')).toHaveText('idle');
    await expect(page.getByTestId('turn-signal')).toHaveText(routeIndicator);
});

async function exerciseManeuver(
    page: Page,
    direction: 'left' | 'right',
    pause: boolean,
): Promise<void> {
    const before = (await page.getByTestId('position').textContent()) ?? '';
    if (pause) {
        await page.evaluate((requestedDirection) => {
            const buttons = Array.from(document.querySelectorAll('button'));
            buttons
                .find(
                    (button) =>
                        button.textContent ===
                        `Change lane ${requestedDirection}`,
                )
                ?.click();
            buttons.find((button) => button.textContent === 'Pause')?.click();
        }, direction);
    } else {
        await page
            .getByRole('button', { name: `Change lane ${direction}` })
            .click();
    }
    await expect(page.getByTestId('maneuver-phase')).toHaveText('signaling');
    await expect(page.getByTestId('turn-signal')).toHaveText(direction);
    await expect(page.getByTestId('progress')).toHaveText('Signaling');
    await expect(page.getByTestId('rejection')).toHaveText('None');
    await expect(page.getByTestId('target-lane')).not.toHaveText('None');
    await expect(page.getByTestId('progress')).not.toHaveText('Idle');
    await expect(page.getByTestId('duration')).not.toHaveText('Idle');
    await expect(
        page.getByRole('button', { name: 'Change lane left' }),
    ).toBeDisabled();
    await expect(
        page.getByRole('button', { name: 'Change lane right' }),
    ).toBeDisabled();
    if (!pause) {
        await expect
            .poll(async () => page.getByTestId('position').textContent())
            .not.toBe(before);
    }
    await expect(page.getByTestId('lane-offset')).toHaveText('0.000');
    if (pause) {
        const stoppedPosition = await page
            .getByTestId('position')
            .textContent();
        const stoppedProgress = await page
            .getByTestId('progress')
            .textContent();
        const stoppedPhase = await page
            .getByTestId('maneuver-phase')
            .textContent();
        await expect(page.getByTestId('speed')).toHaveText('0.00');
        await expect(page.getByTestId('turn-signal')).toHaveText(direction);
        await page.waitForTimeout(500);
        await expect(page.getByTestId('position')).toHaveText(
            stoppedPosition ?? '',
        );
        await expect(page.getByTestId('progress')).toHaveText(
            stoppedProgress ?? '',
        );
        await expect(page.getByTestId('maneuver-phase')).toHaveText(
            stoppedPhase ?? '',
        );
        await page.getByRole('button', { name: 'Resume', exact: true }).click();
        await expect
            .poll(async () => page.getByTestId('position').textContent())
            .not.toBe(stoppedPosition);
        expect(stoppedProgress).not.toBe('Idle');
    }
    await expect(page.getByTestId('target-lane')).toHaveText('None');
    await expect(page.getByTestId('progress')).toHaveText('Idle');
    await expect(page.getByTestId('maneuver-phase')).toHaveText('idle');
    await expect(page.getByTestId('turn-signal')).not.toHaveText(direction);
    expect(
        Number(await page.getByTestId('lane-offset').textContent()),
    ).toBeLessThan(0.01);
}
