import { describe, expect, it } from 'vitest';
import { createRoadNetwork } from '#/roads/network';
import {
    hasOnlyNonSignalMarkingChanges,
    hasTrafficSignalControllersChangedWithoutGeometry,
    hasTrafficSignsChangedWithoutGeometry,
} from '#/scene/vehicles/networkSimulationChanges';

describe('hasTrafficSignsChangedWithoutGeometry', () => {
    it('detects a sign edit with unchanged road geometry', () => {
        const network = createRoadNetwork();
        const changed = { ...network, trafficSigns: [] };

        expect(hasTrafficSignsChangedWithoutGeometry(network, changed)).toBe(
            true,
        );
    });

    it('does not treat a road geometry edit as a sign-only update', () => {
        const network = createRoadNetwork();
        const changed = {
            ...network,
            segments: [...network.segments],
            trafficSigns: [],
        };

        expect(hasTrafficSignsChangedWithoutGeometry(network, changed)).toBe(
            false,
        );
        expect(hasTrafficSignsChangedWithoutGeometry(network, network)).toBe(
            false,
        );
    });
});

describe('signal control changes', () => {
    it('does not classify a signal edit as a marking-only edit', () => {
        const network = createRoadNetwork();
        const edited = { ...network, trafficSignalControllers: [] };
        expect(
            hasTrafficSignalControllersChangedWithoutGeometry(network, edited),
        ).toBe(true);
        expect(hasOnlyNonSignalMarkingChanges(network, edited)).toBe(false);
    });
});
