import { expect, test } from '@playwright/test';

test('loads bundled scenarios directly from the top bar', async ({ page }) => {
    await page.goto('/');
    await expect(
        page.getByRole('status', { name: 'Loading scene…' }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'New Town', exact: true }).click();
    await expect(
        page.getByRole('button', { name: 'Game mode: New Town' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Pine Creek', exact: true }).click();
    await expect(
        page.getByRole('button', { name: 'Game mode: Pine Creek' }),
    ).toBeVisible();
});
