import { describe, expect, it } from 'vitest';
import type { ApproachControl } from '#/roads/markings/roadMarkingConfiguration';
import { createRoadNetwork, type RoadNetwork } from '#/roads/network';
import type { LaneMovementConfiguration } from '#/traffic/lanes/laneMovementConfiguration';
import {
    classifyNetworkSimulationChange,
    hasApproachControlsChangedWithoutGeometry,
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

describe('classifyNetworkSimulationChange', () => {
    it('reports no change for the same network', () => {
        const network = createRoadNetwork();

        expect(classifyNetworkSimulationChange(network, network)).toBe('none');
    });

    it('keeps a crosswalk-only edit as a crossing-stop update', () => {
        const network = createRoadNetwork();
        const edited: RoadNetwork = {
            ...network,
            markingConfiguration: { crosswalks: [] },
        };

        expect(classifyNetworkSimulationChange(network, edited)).toBe(
            'crossing-stops',
        );
    });

    it('reconciles an explicit Lane Connector edit as a lane-movement change', () => {
        const network = createRoadNetwork();
        const laneMovement: LaneMovementConfiguration = {
            arrowVisibility: 'hidden',
            destinations: [],
            direction: 'forward',
            laneIndex: 0,
            mode: 'explicit',
            nodeId: 'junction',
            segmentId: 'approach',
        };
        const edited: RoadNetwork = {
            ...network,
            markingConfiguration: {
                crosswalks: [],
                laneMovements: [laneMovement],
            },
        };

        expect(classifyNetworkSimulationChange(network, edited)).toBe(
            'lane-movements',
        );
    });

    it('reconciles controls after an approach-control-only edit', () => {
        const network: RoadNetwork = withApproachControls(
            createRoadNetwork(),
            [],
        );
        const edited: RoadNetwork = withApproachControls(network, [
            { control: 'stop', nodeId: 'center', segmentId: 'west-road' },
        ]);

        expect(hasApproachControlsChangedWithoutGeometry(network, edited)).toBe(
            true,
        );
        expect(classifyNetworkSimulationChange(network, edited)).toBe(
            'controls',
        );
    });

    it('ignores rebuilt but equal approach controls', () => {
        const controls: readonly ApproachControl[] = [
            { control: 'yield', nodeId: 'center', segmentId: 'west-road' },
        ];
        const network: RoadNetwork = withApproachControls(
            createRoadNetwork(),
            controls,
        );
        const edited: RoadNetwork = withApproachControls(network, [
            ...controls.map((control) => ({ ...control })),
        ]);

        expect(classifyNetworkSimulationChange(network, edited)).toBe(
            'crossing-stops',
        );
    });

    it('reconciles controls after sign and signal edits', () => {
        const network = createRoadNetwork();

        expect(
            classifyNetworkSimulationChange(network, {
                ...network,
                trafficSigns: [],
            }),
        ).toBe('controls');
        expect(
            classifyNetworkSimulationChange(network, {
                ...network,
                trafficSignalControllers: [],
            }),
        ).toBe('controls');
    });

    it('rebuilds the simulation graph after a geometry edit', () => {
        const network = createRoadNetwork();

        expect(
            classifyNetworkSimulationChange(network, {
                ...network,
                segments: [...network.segments],
            }),
        ).toBe('road-geometry');
    });
});

function withApproachControls(
    network: RoadNetwork,
    approachControls: readonly ApproachControl[],
): RoadNetwork {
    return {
        ...network,
        markingConfiguration: { approachControls, crosswalks: [] },
    };
}
