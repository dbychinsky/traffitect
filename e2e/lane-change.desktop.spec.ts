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
        await expect(page.getByTestId('duration')).not.toHaveText('Idle');
        await expect(
            page.getByRole('button', { name: 'Change lane left' }),
        ).toBeDisabled();
        await expect(
            page.getByRole('button', { name: 'Change lane right' }),
        ).toBeDisabled();
        await expect(page.getByTestId('progress')).not.toHaveText('Idle');
        await expect(page.getByTestId('duration')).toHaveText(/^\d+\.\d{2} s$/);
        await expect
            .poll(async () => page.getByTestId('progress').textContent())
            .toBe('Idle');
        await expect(page.getByTestId('current-lane')).toHaveText(
            maneuver.laneIndex,
        );
    }

    await expect(page.getByTestId('target-lane')).toHaveText('None');
    await expect(page.getByTestId('rejection')).toHaveText('None');
});

async function exerciseManeuver(
    page: Page,
    direction: 'left' | 'right',
    pause: boolean,
): Promise<void> {
    const before = (await page.getByTestId('position').textContent()) ?? '';
    await page
        .getByRole('button', { name: `Change lane ${direction}` })
        .click();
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
    await expect
        .poll(async () => page.getByTestId('position').textContent())
        .not.toBe(before);
    if (pause) {
        await page.getByRole('button', { name: 'Pause', exact: true }).click();
        const stoppedPosition = await page
            .getByTestId('position')
            .textContent();
        const stoppedProgress = await page
            .getByTestId('progress')
            .textContent();
        await expect(page.getByTestId('speed')).toHaveText('0.00');
        await page.waitForTimeout(500);
        await expect(page.getByTestId('position')).toHaveText(
            stoppedPosition ?? '',
        );
        await expect(page.getByTestId('progress')).toHaveText(
            stoppedProgress ?? '',
        );
        await page.getByRole('button', { name: 'Resume', exact: true }).click();
        await expect
            .poll(async () => page.getByTestId('position').textContent())
            .not.toBe(stoppedPosition);
        expect(stoppedProgress).not.toBe('Idle');
    }
    const headings: number[] = [];
    const positions: number[][] = [];
    const laneOffsets: number[] = [];
    await expect
        .poll(
            async () => {
                const values = await page.evaluate(() => ({
                    target: document.querySelector(
                        '[data-testid="target-lane"]',
                    )?.textContent,
                    heading: document.querySelector('[data-testid="heading"]')
                        ?.textContent,
                    position: document.querySelector('[data-testid="position"]')
                        ?.textContent,
                    laneOffset: document.querySelector(
                        '[data-testid="lane-offset"]',
                    )?.textContent,
                }));
                headings.push(Number(values.heading));
                positions.push((values.position ?? '').split(',').map(Number));
                laneOffsets.push(Number(values.laneOffset));
                return values.target;
            },
            { timeout: 20_000, intervals: [150] },
        )
        .toBe('None');
    expect(headings.length).toBeGreaterThan(3);
    expect(Math.max(...laneOffsets)).toBeGreaterThan(0.3);
    for (let index = 1; index < headings.length; index += 1) {
        expect(Math.abs(headings[index] - headings[index - 1])).toBeLessThan(
            0.35,
        );
        expect(
            Math.hypot(
                positions[index][0] - positions[index - 1][0],
                positions[index][1] - positions[index - 1][1],
            ),
        ).toBeLessThan(1.5);
    }
    await expect(page.getByTestId('progress')).toHaveText('Idle');
    expect(
        Number(await page.getByTestId('lane-offset').textContent()),
    ).toBeLessThan(0.01);
}
