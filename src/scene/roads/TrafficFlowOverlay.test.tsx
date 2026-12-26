import { act, render } from '@testing-library/react';
import { BufferGeometry } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoadRenderSection } from '#/roads/roadGeometry';
import { createDirectionStripGeometry } from '#/scene/roads/roadRenderGeometry';
import { TrafficFlowOverlay } from '#/scene/roads/TrafficFlowOverlay';
import { sceneColors } from '#/shared/theme/colors';
import { useHudStore } from '#/state/hudStore';
import { useTrafficStatisticsStore } from '#/state/trafficStatisticsStore';

vi.mock('#/scene/roads/roadRenderGeometry', async (importOriginal) => ({
    ...(await importOriginal<
        typeof import('#/scene/roads/roadRenderGeometry')
    >()),
    createDirectionStripGeometry: vi.fn(() => new BufferGeometry()),
}));

describe('TrafficFlowOverlay', () => {
    beforeEach(() => {
        // React DOM does not know the Three.js elements.
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        vi.mocked(createDirectionStripGeometry).mockClear();
        useHudStore.setState({ isTrafficFlowVisible: false });
        setEfficiencies([]);
    });

    afterEach(() => {
        useTrafficStatisticsStore.setState({ snapshot: null });
        vi.restoreAllMocks();
    });

    it('creates nothing while it is off', () => {
        render(<TrafficFlowOverlay sections={[createSection('two-lane')]} />);

        expect(createDirectionStripGeometry).not.toHaveBeenCalled();
    });

    it('colours directions independently and keeps their geometry', () => {
        useHudStore.setState({ isTrafficFlowVisible: true });
        const sections = [createSection('asymmetric-1-forward-2-backward')];
        render(<TrafficFlowOverlay sections={sections} />);
        expect(readColors()).toEqual([
            sceneColors.trafficFlowUnknown,
            sceneColors.trafficFlowUnknown,
        ]);
        expect(createDirectionStripGeometry).toHaveBeenCalledTimes(2);

        act(() =>
            setEfficiencies([
                ['road:forward', 0.1],
                ['road:backward', 0.95],
            ]),
        );
        expect(readColors()).toEqual([
            sceneColors.trafficFlowCongested,
            sceneColors.trafficFlowFree,
        ]);
        act(() => setEfficiencies([['road:forward', 0.5]]));
        expect(readColors()).toEqual([
            sceneColors.trafficFlowModerate,
            sceneColors.trafficFlowUnknown,
        ]);
        expect(createDirectionStripGeometry).toHaveBeenCalledTimes(2);
    });

    it('draws one strip for a one-way road', () => {
        useHudStore.setState({ isTrafficFlowVisible: true });
        render(
            <TrafficFlowOverlay
                sections={[createSection('one-way-two-lane')]}
            />,
        );

        expect(readColors()).toHaveLength(1);
    });
});

function readColors(): readonly (string | null)[] {
    return [...document.querySelectorAll('meshbasicmaterial')].map((material) =>
        material.getAttribute('color'),
    );
}

function setEfficiencies(
    entries: readonly (readonly [string, number])[],
): void {
    useTrafficStatisticsStore.setState({
        snapshot: {
            directionEfficiencies: new Map(entries),
            efficiencyHistory: [],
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

function createSection(
    profile: RoadRenderSection['profile'],
): RoadRenderSection {
    return {
        endJunctionId: null,
        endPoint: { x: 10, z: 0 },
        hasEndCap: true,
        hasEndCurvedJunction: false,
        hasEndJunction: false,
        hasStartCap: true,
        hasStartCurvedJunction: false,
        hasStartJunction: false,
        id: 'road',
        pathPoints: [
            { x: 0, z: 0 },
            { x: 10, z: 0 },
        ],
        profile,
        startJunctionId: null,
        startPoint: { x: 0, z: 0 },
    };
}
