import { describe, expect, it } from 'vitest';
import {
    getPavementWordTemplateId,
    isHudPavementWordTool,
} from '#/components/Hud/editorToolRegistry';

describe('editor tool registry', () => {
    it.each([
        ['word-only', 'ONLY'],
        ['word-slow', 'SLOW'],
        ['word-stop', 'STOP'],
        ['word-stop-ahead', 'STOP_AHEAD'],
        ['word-yield-ahead', 'YIELD_AHEAD'],
    ] as const)('maps the %s tool to the %s template', (tool, templateId) => {
        expect(isHudPavementWordTool(tool)).toBe(true);
        expect(getPavementWordTemplateId(tool)).toBe(templateId);
    });

    it('does not treat other tools as pavement-word tools', () => {
        expect(isHudPavementWordTool('stop-line')).toBe(false);
        expect(isHudPavementWordTool('crosswalk')).toBe(false);
        expect(isHudPavementWordTool(undefined)).toBe(false);
    });
});
