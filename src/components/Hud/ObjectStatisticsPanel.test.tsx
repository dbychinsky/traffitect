import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { MobileHud } from '#/components/Hud/MobileHud';
import { ObjectStatisticsPanel } from '#/components/Hud/ObjectStatisticsPanel';
import type { RoadNetwork } from '#/roads/network';
import { useHudStore } from '#/state/hudStore';
import { useHudWindowStore } from '#/state/hudWindowStore';
import { useInterfaceLayoutStore } from '#/state/interfaceLayoutStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useTrafficStatisticsStore } from '#/state/trafficStatisticsStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import {
    EMPTY_TRAFFIC_TOTALS,
    type TrafficMetrics,
    type TrafficTotals,
} from '#/traffic/analytics/trafficMetrics';

const NETWORK: RoadNetwork = {
    nodes: [
        { id: 'west', point: { x: -10, z: 0 } },
        { id: 'east', point: { x: 10, z: 0 } },
    ],
    segments: [
        {
            endNodeId: 'east',
            id: 'road',
            profile: 'asymmetric-1-forward-2-backward',
            startNodeId: 'west',
        },
    ],
};

describe('ObjectStatisticsPanel', () => {
    beforeEach(() => {
        useInterfaceLayoutStore.setState({ preference: 'desktop' });
        useHudWindowStore.setState({ layouts: {} });
        useVehicleDemoStore.setState({ status: 'running' });
        useRoadEditorStore.setState({ network: NETWORK });
        useHudStore.setState({
            activeCategory: null,
            isTrafficFlowVisible: true,
            selectedObject: null,
            selectedTrafficElement: null,
        });
        useTrafficStatisticsStore.setState({ snapshot: null });
    });

    it('appears only for a selection in the traffic flow overlay', () => {
        render(<ObjectStatisticsPanel />);
        expect(screen.queryByRole('region')).not.toBeInTheDocument();

        act(selectRoad);
        expect(
            screen.getByRole('region', { name: 'Road statistics' }),
        ).toBeInTheDocument();
        expect(
            screen.getByText('Start traffic to collect statistics.'),
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Close Road statistics' }),
        );
        expect(useHudStore.getState().selectedObject).toBeNull();
        expect(screen.queryByRole('region')).not.toBeInTheDocument();
    });

    it('shows every metric and the history of the road, a direction and a lane', () => {
        publishStatistics();
        selectRoad();
        render(<ObjectStatisticsPanel />);

        expect(readMetrics()).toEqual({
            'Active vehicles': '6',
            'Average delay': '2.0 s',
            'Average speed': '1.5 units/s',
            'Congested vehicles': '1',
            Throughput: '9 vehicles/min',
        });
        expect(readEfficiency()).toBe('60%');
        expect(readHistory()).toEqual(['60%', '50%']);

        fireEvent.click(screen.getByRole('radio', { name: 'Westbound' }));
        expect(readMetrics()['Active vehicles']).toBe('5');
        expect(readEfficiency()).toBe('40%');
        expect(readHistory()).toEqual(['40%', 'No vehicles']);

        fireEvent.click(screen.getByRole('radio', { name: 'Lane 2 (inner)' }));
        expect(readMetrics()['Active vehicles']).toBe('3');
        expect(readEfficiency()).toBe('20%');
        expect(readHistory()).toEqual(['20%', 'No vehicles']);
        expect(useHudStore.getState().selectedTrafficElement).toEqual({
            id: 'road:backward:1',
            kind: 'lanes',
        });
    });

    it('shows an intersection without road parts', () => {
        publishStatistics();
        useHudStore.getState().selectObject({
            category: 'junctions',
            id: 'crossing',
            kind: 'junction',
        });
        render(<ObjectStatisticsPanel />);

        expect(
            screen.getByRole('region', { name: 'Intersection statistics' }),
        ).toBeInTheDocument();
        expect(screen.queryByRole('radio')).not.toBeInTheDocument();
        expect(readEfficiency()).toBe('80%');
        expect(screen.getByText(/on the approaches/)).toBeInTheDocument();
    });

    it('replaces the map controls on a small screen and gives way to tools', () => {
        useInterfaceLayoutStore.setState({ preference: 'mobile' });
        selectRoad();
        render(<MobileHud />);

        expect(
            screen.getByRole('region', { name: 'Road statistics' }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('figure', { name: 'Traffic flow legend' }),
        ).not.toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Open traffic statistics' }),
        );
        expect(
            screen.queryByRole('region', { name: 'Road statistics' }),
        ).not.toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Close traffic statistics' }),
        );
        expect(
            screen.getByRole('region', { name: 'Road statistics' }),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        expect(
            screen.queryByRole('region', { name: 'Road statistics' }),
        ).not.toBeInTheDocument();
    });
});

function selectRoad(): void {
    useHudStore.getState().selectObject({
        category: 'roads',
        id: 'road',
        kind: 'road',
        point: { x: 0, z: 0 },
    });
}

function publishStatistics(): void {
    const directions = new Map([
        ['road:backward', createMetrics(5, 0.4)],
        ['road:forward', createMetrics(1, 0.9)],
    ]);
    const intersections = new Map([['crossing', createMetrics(2, 0.8)]]);
    const lanes = new Map([
        ['road:backward:0', createMetrics(2, 0.5)],
        ['road:backward:1', createMetrics(3, 0.2)],
        ['road:forward:0', createMetrics(1, 0.9)],
    ]);
    const segments = new Map([['road', createMetrics(6, 0.6)]]);
    const createSample = (
        endSeconds: number,
        elements: Readonly<
            Record<
                'directions' | 'intersections' | 'lanes' | 'segments',
                ReadonlyMap<string, TrafficTotals>
            >
        >,
    ) => ({
        ...elements,
        activeVehicles: 6,
        congestedVehicles: 1,
        endSeconds,
        network: EMPTY_TRAFFIC_TOTALS,
        startSeconds: endSeconds - 5,
        trips: { completedTrips: 0, tripDelaySeconds: 0, tripSeconds: 0 },
    });

    useTrafficStatisticsStore.setState({
        snapshot: {
            completedScenarioTrips: 0,
            directionEfficiencies: new Map(),
            efficiencyHistory: [],
            elements: { directions, intersections, lanes, segments },
            history: [
                createSample(5, {
                    directions: new Map([['road:backward', createTotals(0.4)]]),
                    intersections: new Map(),
                    lanes: new Map([['road:backward:1', createTotals(0.2)]]),
                    segments: new Map([['road', createTotals(0.6)]]),
                }),
                createSample(10, {
                    directions: new Map(),
                    intersections: new Map(),
                    lanes: new Map(),
                    segments: new Map([['road', createTotals(0.5)]]),
                }),
            ],
            intersectionEfficiencies: new Map(),
            network: {
                ...createMetrics(8, 0.7),
                averageTripDelaySeconds: null,
                averageTripSeconds: null,
                completedTrips: 0,
            },
            simulationSeconds: 12,
            windowSeconds: 12,
        },
    });
}

function createMetrics(
    activeVehicles: number,
    efficiency: number,
): TrafficMetrics {
    return {
        activeVehicles,
        averageDelaySeconds: 2,
        averageSpeed: 1.5,
        congestedVehicles: 1,
        efficiency,
        throughputPerMinute: 9,
    };
}

function createTotals(efficiency: number): TrafficTotals {
    return {
        ...EMPTY_TRAFFIC_TOTALS,
        freeFlowSeconds: efficiency * 10,
        vehicleSeconds: 10,
    };
}

function readEfficiency(): string | null {
    return screen.getByRole('status', { name: 'Flow efficiency' }).textContent;
}

function readHistory(): readonly (string | null)[] {
    return screen.getAllByRole('cell').map((cell) => cell.textContent);
}

function readMetrics(): Record<string, string> {
    return Object.fromEntries(
        screen
            .getAllByRole('term')
            .map((term) => [
                term.textContent ?? '',
                term.nextElementSibling?.textContent ?? '',
            ]),
    );
}
