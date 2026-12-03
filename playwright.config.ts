import { defineConfig, devices } from '@playwright/test';

const baseURL: string = 'http://127.0.0.1:5187';

export default defineConfig({
    testDir: './e2e',
    testMatch: '**/*.desktop.spec.ts',
    fullyParallel: false,
    forbidOnly: true,
    retries: 0,
    workers: 1,
    reporter: [
        ['list'],
        ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ],
    outputDir: 'test-results',
    use: {
        baseURL,
        browserName: 'chromium',
        viewport: { width: 1280, height: 720 },
        permissions: ['clipboard-read', 'clipboard-write'],
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
        video: 'retain-on-failure',
    },
    projects: [
        {
            name: 'chromium-desktop',
            testMatch: '**/*.desktop.spec.ts',
            use: { ...devices['Desktop Chrome'] },
        },
        {
            name: 'chromium-mobile-portrait',
            testMatch: '**/*.mobile.spec.ts',
            use: { ...devices['Pixel 7'] },
        },
        {
            name: 'chromium-mobile-landscape',
            testMatch: '**/*.mobile.spec.ts',
            use: {
                ...devices['Pixel 7'],
                screen: { width: 915, height: 412 },
                viewport: { width: 915, height: 412 },
            },
        },
    ],
    webServer: {
        command: 'npm run dev:e2e',
        url: `${baseURL}/`,
        reuseExistingServer: false,
        timeout: 120_000,
    },
});
