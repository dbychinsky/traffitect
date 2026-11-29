import { beforeEach, describe, expect, it } from 'vitest';
import {
    APP_PREFERENCE_STORAGE_KEYS,
    clearAppPreferences,
} from '#/state/appPreferences';

describe('clearAppPreferences', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });

    it('removes Traffitect preferences but preserves unrelated site data', () => {
        for (const key of Object.values(APP_PREFERENCE_STORAGE_KEYS)) {
            window.localStorage.setItem(key, 'saved');
        }
        window.localStorage.setItem('other-site-data', 'preserve');

        expect(clearAppPreferences()).toBe(true);

        for (const key of Object.values(APP_PREFERENCE_STORAGE_KEYS)) {
            expect(window.localStorage.getItem(key)).toBeNull();
        }
        expect(window.localStorage.getItem('other-site-data')).toBe('preserve');
    });
});
