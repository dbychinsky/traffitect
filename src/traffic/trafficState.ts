import type { LaneGraphBuildResult } from '#/routing/laneGraph';
import {
    createDefaultSignalPlans,
    getSignalJunctionIds,
    validateJunctionSignalPlan,
    type JunctionSignalPlan,
    type SignalPlanDiagnostic,
} from './junctionSignals';
import {
    assignTrafficDemand,
    type TrafficDemand,
    type TrafficFlowAssignment,
} from './trafficFlows';

/** Groups all M7 values derived from the current accepted M6 graph. */
export interface TrafficDerivedState {
    readonly trafficFlowAssignment: TrafficFlowAssignment;
    readonly signalPlans: Readonly<Record<string, JunctionSignalPlan>>;
    readonly signalPlanDiagnostics: Readonly<
        Record<string, readonly SignalPlanDiagnostic[]>
    >;
}

/** Rebuilds M7 assignments and valid plans without mutating road or lane state. */
export function deriveTrafficState(
    laneGraphResult: LaneGraphBuildResult,
    trafficDemands: readonly TrafficDemand[],
    unavailableSegmentIds: readonly string[],
    previousSignalPlans: Readonly<Record<string, JunctionSignalPlan>> = {},
): TrafficDerivedState {
    const trafficFlowAssignment = assignTrafficDemand(
        laneGraphResult.graph,
        trafficDemands,
        new Set(unavailableSegmentIds),
    );
    if (laneGraphResult.status !== 'valid') {
        return {
            trafficFlowAssignment,
            signalPlans: {},
            signalPlanDiagnostics: {},
        };
    }
    const defaults = createDefaultSignalPlans(laneGraphResult.graph);
    const signalPlans: Record<string, JunctionSignalPlan> = {};
    const signalPlanDiagnostics: Record<
        string,
        readonly SignalPlanDiagnostic[]
    > = {};
    for (const junctionNodeId of getSignalJunctionIds(laneGraphResult.graph)) {
        const candidate =
            previousSignalPlans[junctionNodeId] ?? defaults[junctionNodeId];
        if (candidate === undefined) {
            continue;
        }
        const validation = validateJunctionSignalPlan(
            laneGraphResult.graph,
            candidate,
        );
        if (validation.status === 'valid') {
            signalPlans[junctionNodeId] = validation.plan;
            signalPlanDiagnostics[junctionNodeId] = validation.diagnostics;
            continue;
        }
        const fallback = defaults[junctionNodeId];
        if (fallback !== undefined) {
            signalPlans[junctionNodeId] = fallback;
            signalPlanDiagnostics[junctionNodeId] = validation.diagnostics;
        }
    }
    return {
        trafficFlowAssignment,
        signalPlans,
        signalPlanDiagnostics,
    };
}
