import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { createTrafficFlowPatches } from '#/scene/roads/trafficFlowPatches';
import { TrafficFlowOverlay } from '#/scene/roads/TrafficFlowOverlay';
import { sceneColors } from '#/shared/theme/colors';
import { useHudStore } from '#/state/hudStore';
import { useTrafficStatisticsStore } from '#/state/trafficStatisticsStore';

vi.mock('#/scene/roads/trafficFlowPatches', { spy: true });

const LAYOUT = createRoadRenderLayout(PERPENDICULAR_T_JUNCTION_NETWORK);

describe('TrafficFlowOverlay', () => {
    beforeEach(() => {
        // React DOM does not know the Three.js elements.
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        vi.mocked(createTrafficFlowPatches).mockClear();
        useHudStore.setState({ isTrafficFlowVisible: false });
        setEfficiencies([], []);
    });

    afterEach(() => {
        useTrafficStatisticsStore.setState({ snapshot: null });
    });

    it('creates nothing while it is off', () => {
        render(<TrafficFlowOverlay layout={LAYOUT} />);

        expect(createTrafficFlowPatches).not.toHaveBeenCalled();
    });

    it('replaces only the colours when statistics change', () => {
        useHudStore.setState({ isTrafficFlowVisible: true });
        render(<TrafficFlowOverlay layout={LAYOUT} />);
        expect(new Set(readColors())).toEqual(
            new Set([sceneColors.trafficFlowUnknown]),
        );

        act(() =>
            setEfficiencies(
                [
                    ['main-west:forward', 0.1],
                    ['main-west:backward', 0.95],
                ],
                [['junction', 0.5]],
            ),
        );
        const colors = readColors();
        // Each direction has its road strip and its rounded end.
        expect(count(colors, sceneColors.trafficFlowCongested)).toBe(2);
        expect(count(colors, sceneColors.trafficFlowFree)).toBe(2);
        expect(count(colors, sceneColors.trafficFlowModerate)).toBe(1);
        expect(createTrafficFlowPatches).toHaveBeenCalledTimes(1);
    });
});

function count(colors: readonly (string | null)[], color: string): number {
    return colors.filter((candidate) => candidate === color).length;
}

function readColors(): readonly (string | null)[] {
    return [...document.querySelectorAll('meshbasicmaterial')].map((material) =>
        material.getAttribute('color'),
    );
}

function setEfficiencies(
    directions: readonly (readonly [string, number])[],
    intersections: readonly (readonly [string, number])[],
): void {
    useTrafficStatisticsStore.setState({
        snapshot: {
            completedScenarioTrips: 0,
            directionEfficiencies: new Map(directions),
            efficiencyHistory: [],
            elements: {
                directions: new Map(),
                intersections: new Map(),
                lanes: new Map(),
                segments: new Map(),
            },
            history: [],
            intersectionEfficiencies: new Map(intersections),
            network: {
                activeVehicles: 0,
                averageDelaySeconds: null,
                averageSpeed: null,
                averageTripDelaySeconds: null,
                averageTripSeconds: null,
                completedTrips: 0,
                congestedVehicles: 0,
                efficiency: null,
                throughputPerMinute: 0,
            },
            simulationSeconds: 0,
            windowSeconds: 0,
        },
    });
}
