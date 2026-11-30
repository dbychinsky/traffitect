import { describe, expect, it } from 'vitest';
import {
    buildLaneGraph,
    type LaneConnection,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import {
    createCourtesyConfiguration,
    type CourtesyConfiguration,
} from '#/traffic/vehicles/junctionCourtesy';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const FIXED_STEP_SECONDS: number = 0.1;
const WAITING_DURATION_SECONDS: number = 15;

describe('VehicleSimulation voluntary courtesy', () => {
    it('admits an eligible waiting secondary-road vehicle without bypassing safety', () => {
        const simulation: VehicleSimulation = createSimulation({
            averageAcceptanceProbability: 1,
        });

        advanceSimulation(simulation, WAITING_DURATION_SECONDS - 0.1);

        expect(simulation.getJunctionMetrics()).toMatchObject({
            courtesyAcceptedOffers: 0,
            courtesyOpportunities: 0,
        });

        simulation.advance(FIXED_STEP_SECONDS);

        expect(simulation.getJunctionMetrics()).toMatchObject({
            activeCourtesyAgreements: 1,
            courtesyOpportunities: 1,
        });
        expect(simulation.getVehicleSignals().get('main')?.headlightFlash).toBe(
            true,
        );

        let observedGratitudeHazards: boolean = false;

        for (let step: number = 0; step < 120; step += 1) {
            simulation.advance(FIXED_STEP_SECONDS);
            observedGratitudeHazards ||= Boolean(
                simulation.getVehicleSignals().get('side')?.hazardLights,
            );
        }

        expect(simulation.getVehicle('side')?.movementState).toBe('completed');
        expect(observedGratitudeHazards).toBe(true);
        expect(simulation.getJunctionMetrics()).toMatchObject({
            courtesyAcceptedOffers: 1,
            courtesyCompletedAgreements: 1,
        });
    });

    it('uses the configured seed to reproduce acceptance and rejection metrics', () => {
        const first: VehicleSimulation = createSimulation({
            averageAcceptanceProbability: 0.2,
            seed: 987654,
        });
        const second: VehicleSimulation = createSimulation({
            averageAcceptanceProbability: 0.2,
            seed: 987654,
        });

        advanceSimulation(first, WAITING_DURATION_SECONDS + 1);
        advanceSimulation(second, WAITING_DURATION_SECONDS + 1);

        expect(first.getJunctionMetrics()).toMatchObject({
            courtesyAcceptedOffers:
                second.getJunctionMetrics().courtesyAcceptedOffers,
            courtesyOpportunities:
                second.getJunctionMetrics().courtesyOpportunities,
            courtesyRejectedOffers:
                second.getJunctionMetrics().courtesyRejectedOffers,
        });
    });

    it('reports courtesy metrics through traffic diagnostics without a network scan', () => {
        const simulation: VehicleSimulation = createSimulation({
            averageAcceptanceProbability: 1,
        });

        advanceSimulation(simulation, WAITING_DURATION_SECONDS);

        expect(simulation.getTrafficDiagnostics().courtesy).toMatchObject({
            activeAgreements: 1,
            eligibleJunctionCount: 1,
            opportunities: 1,
        });
    });

    it('preserves active courtesy agreements and metrics across reconciliation', () => {
        const graph: LaneGraph = createCourtesyGraph();
        const simulation: VehicleSimulation = createSimulation({
            averageAcceptanceProbability: 1,
        });
        advanceSimulation(simulation, WAITING_DURATION_SECONDS);
        const diagnosticsBefore = simulation.getTrafficDiagnostics();
        const metricsBefore = simulation.getJunctionMetrics();

        const reconciled: VehicleSimulation = simulation.reconcileLaneGraph(
            graph,
            {},
        );

        expect(reconciled.getJunctionMetrics()).toEqual(metricsBefore);
        expect(reconciled.getJunctionMetrics().activeCourtesyAgreements).toBe(
            1,
        );
        expect(reconciled.getTrafficDiagnostics()).toEqual(diagnosticsBefore);
    });

    it('clears active agreements and diagnostics on simulation reset', () => {
        const simulation: VehicleSimulation = createSimulation({
            averageAcceptanceProbability: 1,
        });

        advanceSimulation(simulation, WAITING_DURATION_SECONDS);
        simulation.reset();

        expect(simulation.getJunctionMetrics()).toMatchObject({
            activeCourtesyAgreements: 0,
            courtesyOpportunities: 0,
        });
        expect(simulation.getTrafficDiagnostics().courtesy).toMatchObject({
            activeAgreements: 0,
            opportunities: 0,
        });
    });

    it('compares identical courtesy-enabled and disabled scenarios', () => {
        const enabled: CourtesyScenarioMeasurement = measureScenario(
            true,
            false,
        );
        const disabled: CourtesyScenarioMeasurement = measureScenario(
            false,
            false,
        );
        const wideEnabled: CourtesyScenarioMeasurement = measureScenario(
            true,
            true,
        );
        const wideDisabled: CourtesyScenarioMeasurement = measureScenario(
            false,
            true,
        );

        expect(enabled.completedSideRoutes).toBeGreaterThan(
            disabled.completedSideRoutes,
        );
        expect(enabled.courtesyOpportunities).toBeGreaterThan(0);
        expect(wideEnabled.courtesyOpportunities).toBe(0);
        expect(wideEnabled.completedSideRoutes).toBe(
            wideDisabled.completedSideRoutes,
        );
    });
});

interface CourtesyScenarioMeasurement {
    readonly completedSideRoutes: number;
    readonly courtesyOpportunities: number;
    readonly elapsedMilliseconds: number;
    readonly maximumWaitingSeconds: number;
    readonly totalJunctionAdmissions: number;
}

function createSimulation(
    courtesyOverrides: Partial<CourtesyConfiguration>,
): VehicleSimulation {
    const graph: LaneGraph = createCourtesyGraph();
    const simulation: VehicleSimulation = new VehicleSimulation(graph, null, {
        courtesy: createCourtesyConfiguration(courtesyOverrides),
        fixedStepSeconds: FIXED_STEP_SECONDS,
        rerouteWaitSeconds: Number.MAX_SAFE_INTEGER,
    });

    simulation.spawn(
        'side',
        createRoute(graph, 'north-road:forward:0'),
        9,
        0,
        2,
    );
    simulation.spawn(
        'main',
        createRoute(graph, 'west-road:forward:0'),
        8,
        0,
        0,
    );
    return simulation;
}

function measureScenario(
    isCourtesyEnabled: boolean,
    isWideJunction: boolean,
): CourtesyScenarioMeasurement {
    const simulation: VehicleSimulation = isWideJunction
        ? createWideSimulation(isCourtesyEnabled)
        : createSimulation({
              averageAcceptanceProbability: 1,
              isEnabled: isCourtesyEnabled,
          });
    const startMilliseconds: number = performance.now();
    let maximumWaitingSeconds: number = 0;

    for (let step: number = 0; step < 400; step += 1) {
        simulation.advance(FIXED_STEP_SECONDS);
        const side = simulation.getVehicle('side');

        if (side?.movementState === 'running' && side.speed <= 0.05) {
            maximumWaitingSeconds += FIXED_STEP_SECONDS;
        }
    }

    return {
        completedSideRoutes:
            simulation.getVehicle('side')?.movementState === 'completed'
                ? 1
                : 0,
        courtesyOpportunities:
            simulation.getJunctionMetrics().courtesyOpportunities,
        elapsedMilliseconds: performance.now() - startMilliseconds,
        maximumWaitingSeconds,
        totalJunctionAdmissions:
            simulation.getJunctionMetrics().totalJunctionAdmissions,
    };
}

function createWideSimulation(isCourtesyEnabled: boolean): VehicleSimulation {
    const graph: LaneGraph = buildLaneGraph({
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
        ],
        segments: [
            {
                endNodeId: 'center',
                id: 'west-road',
                profile: 'four-lane',
                startNodeId: 'west',
            },
            {
                endNodeId: 'east',
                id: 'east-road',
                profile: 'four-lane',
                startNodeId: 'center',
            },
            {
                endNodeId: 'center',
                id: 'north-road',
                profile: 'two-lane',
                startNodeId: 'north',
            },
        ],
    });
    const simulation: VehicleSimulation = new VehicleSimulation(graph, null, {
        courtesy: createCourtesyConfiguration({
            averageAcceptanceProbability: 1,
            isEnabled: isCourtesyEnabled,
        }),
        fixedStepSeconds: FIXED_STEP_SECONDS,
        rerouteWaitSeconds: Number.MAX_SAFE_INTEGER,
    });

    simulation.spawn(
        'side',
        createRoute(graph, 'north-road:forward:0'),
        9,
        0,
        2,
    );
    simulation.spawn(
        'main',
        createRoute(graph, 'west-road:forward:0'),
        8,
        0,
        0,
    );
    return simulation;
}

function advanceSimulation(
    simulation: VehicleSimulation,
    durationSeconds: number,
): void {
    const stepCount: number = Math.round(durationSeconds / FIXED_STEP_SECONDS);

    for (let step: number = 0; step < stepCount; step += 1) {
        simulation.advance(FIXED_STEP_SECONDS);
    }
}

function createRoute(graph: LaneGraph, sourceLaneId: string): VehicleRoute {
    const connection: LaneConnection | undefined = graph.connections.find(
        (candidate) =>
            candidate.sourceLaneId === sourceLaneId &&
            candidate.targetLaneId === 'east-road:forward:0',
    );

    if (connection === undefined) {
        throw new Error(`Expected a route from ${sourceLaneId}.`);
    }

    return {
        start: { distance: 0, laneId: sourceLaneId },
        steps: [
            { id: sourceLaneId, kind: 'lane' },
            { id: connection.id, kind: 'connection' },
            { id: 'east-road:forward:0', kind: 'lane' },
        ],
    };
}

function createCourtesyGraph(): LaneGraph {
    return buildLaneGraph({
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
        ],
        segments: [
            {
                endNodeId: 'center',
                id: 'west-road',
                profile: 'two-lane',
                startNodeId: 'west',
            },
            {
                endNodeId: 'east',
                id: 'east-road',
                profile: 'two-lane',
                startNodeId: 'center',
            },
            {
                endNodeId: 'center',
                id: 'north-road',
                profile: 'one-way-one-lane',
                startNodeId: 'north',
            },
        ],
    });
}
