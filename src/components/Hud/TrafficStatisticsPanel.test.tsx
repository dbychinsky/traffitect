import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { TrafficStatisticsPanel } from '#/components/Hud/TrafficStatisticsPanel';
import { useHudWindowStore } from '#/state/hudWindowStore';
import { useInterfaceLayoutStore } from '#/state/interfaceLayoutStore';
import {
    useTrafficStatisticsStore,
    type TrafficStatisticsSnapshot,
} from '#/state/trafficStatisticsStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';

const SNAPSHOT: TrafficStatisticsSnapshot = {
    completedScenarioTrips: 0,
    directionEfficiencies: new Map(),
    elements: {
        directions: new Map(),
        intersections: new Map(),
        lanes: new Map(),
        segments: new Map(),
    },
    history: [],
    intersectionEfficiencies: new Map(),
    efficiencyHistory: [
        { efficiency: 0.9, endSeconds: 605 },
        { efficiency: 0.8, endSeconds: 610 },
        { efficiency: null, endSeconds: 615 },
        { efficiency: 0.7, endSeconds: 620 },
    ],
    network: {
        activeVehicles: 23,
        averageDelaySeconds: 4.24,
        averageSpeed: 1.75,
        averageTripDelaySeconds: 12,
        averageTripSeconds: 65.4,
        completedTrips: 41,
        congestedVehicles: 2,
        efficiency: 0.734,
        throughputPerMinute: 11.6,
    },
    simulationSeconds: 623,
    windowSeconds: 58,
};

describe('TrafficStatisticsPanel', () => {
    beforeEach(() => {
        useInterfaceLayoutStore.setState({ preference: 'desktop' });
        useHudWindowStore.setState({ layouts: {} });
        useTrafficStatisticsStore.setState({ snapshot: null });
        useVehicleDemoStore.setState({ status: 'idle' });
    });

    it('is collapsed by default on desktop', () => {
        render(<TrafficStatisticsPanel />);

        expect(screen.queryByText('Average trip time')).not.toBeInTheDocument();
        openPanel();
        expect(screen.getByText('Average trip time')).toBeInTheDocument();
        expect(
            screen.getByRole('button', {
                name: 'Drag Traffic statistics window',
            }),
        ).toBeInTheDocument();
    });

    it('shows every network metric', () => {
        useVehicleDemoStore.setState({ status: 'running' });
        useTrafficStatisticsStore.setState({ snapshot: SNAPSHOT });
        render(<TrafficStatisticsPanel />);
        openPanel();

        expect(
            screen.getByRole('status', { name: 'Traffic flow efficiency' }),
        ).toHaveTextContent('73%');
        expect(readMetrics()).toEqual({
            'Active vehicles': '23',
            'Average delay': '4.2 s',
            'Average speed': '1.8 units/s',
            'Average trip time': '1:05',
            'Completed trips': '41',
            'Congested vehicles': '2',
            Throughput: '12 trips/min',
        });
        expect(screen.getByText(/last 58 s/)).toBeInTheDocument();
    });

    it('explains missing data instead of showing zeros', () => {
        render(<TrafficStatisticsPanel />);
        openPanel();

        expect(
            screen.getByText('Start traffic to collect statistics.'),
        ).toBeInTheDocument();
        expect(screen.getByText('No history yet')).toBeInTheDocument();
        expect(new Set(Object.values(readMetrics()))).toEqual(new Set(['—']));
    });

    it('keeps the values of a paused simulation and returns to the empty state after a restart', () => {
        useVehicleDemoStore.setState({ status: 'paused' });
        useTrafficStatisticsStore.setState({ snapshot: SNAPSHOT });
        render(<TrafficStatisticsPanel />);
        openPanel();

        expect(screen.getByText(/Simulation paused/)).toBeInTheDocument();
        expect(readMetrics()['Completed trips']).toBe('41');

        act(() =>
            useTrafficStatisticsStore.setState({
                snapshot: {
                    completedScenarioTrips: 0,
                    directionEfficiencies: new Map(),
                    elements: {
                        directions: new Map(),
                        intersections: new Map(),
                        lanes: new Map(),
                        segments: new Map(),
                    },
                    history: [],
                    intersectionEfficiencies: new Map(),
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
            }),
        );
        expect(
            screen.getByText('Start traffic to collect statistics.'),
        ).toBeInTheDocument();
        expect(screen.queryAllByTestId('efficiency-line')).toHaveLength(0);
    });

    it('leaves a gap in the chart for an interval without vehicles', () => {
        useTrafficStatisticsStore.setState({ snapshot: SNAPSHOT });
        render(<TrafficStatisticsPanel />);
        openPanel();

        expect(screen.getAllByTestId('efficiency-line')).toHaveLength(2);
        expect(screen.getByRole('cell', { name: 'No vehicles' })).toBeVisible();
    });

    it('reads chart values with the arrow keys', () => {
        useTrafficStatisticsStore.setState({ snapshot: SNAPSHOT });
        render(<TrafficStatisticsPanel />);
        openPanel();
        const chart = screen.getByRole('group', {
            name: /Flow efficiency history/,
        });

        fireEvent.keyDown(chart, { key: 'ArrowLeft' });
        expect(screen.getByText('0:03 ago: 70%')).toBeInTheDocument();
        fireEvent.keyDown(chart, { key: 'ArrowLeft' });
        expect(screen.getByText('0:13 ago: 80%')).toBeInTheDocument();
        fireEvent.blur(chart);
        expect(screen.getByText('Last 10 min')).toBeInTheDocument();
    });
});

function openPanel(): void {
    fireEvent.click(
        screen.getByRole('button', { name: 'Restore Traffic statistics' }),
    );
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
