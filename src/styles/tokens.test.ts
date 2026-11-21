import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const generatedTokensCss: string = readFileSync(
    resolve(process.cwd(), 'src/styles/tokens/tokens.css'),
    'utf8',
);
const globalStyleAliases: string = readFileSync(
    resolve(process.cwd(), 'src/styles/index.css'),
    'utf8',
);

describe('generated design token variables', () => {
    it('keeps global aliases aligned with generated variable names', () => {
        const expectedAliases: readonly string[] = [
            '--color-scene-background: var(--semantic-color-sceneBackground)',
            '--color-text-primary: var(--semantic-color-textPrimary)',
            '--color-text-muted: var(--semantic-color-textMuted)',
            '--color-road-tool-accent: var(--semantic-color-roadToolAccent)',
            '--color-road-trajectory: var(--semantic-color-roadTrajectory)',
        ];

        for (const alias of expectedAliases) {
            expect(globalStyleAliases).toContain(alias);
        }
    });

    it('contains every semantic variable referenced by global aliases', () => {
        const variableNames: readonly string[] = [
            '--semantic-color-sceneBackground',
            '--semantic-color-textPrimary',
            '--semantic-color-textMuted',
            '--semantic-color-roadToolAccent',
            '--semantic-color-roadTrajectory',
        ];

        for (const variableName of variableNames) {
            expect(generatedTokensCss).toContain(`${variableName}:`);
        }
    });
});
