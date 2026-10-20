import type { LaneGraph } from '#/routing/laneGraph';

const DEFAULT_GREEN_DURATION_SECONDS = 8;
const DEFAULT_CLEARANCE_DURATION_SECONDS = 2;
const MAX_SIGNAL_CYCLE_SECONDS = 300;

/** Describes whether a phase permits traffic or clears the junction. */
export type SignalPhaseKind = 'green' | 'clearance';

/** One fixed-duration phase granting permission to stable M6 movements. */
export interface SignalPhase {
    readonly id: string;
    readonly kind: SignalPhaseKind;
    readonly durationSeconds: number;
    readonly permittedConnectionIds: readonly string[];
}

/** A serializable fixed-time plan owned by one source junction. */
export interface JunctionSignalPlan {
    readonly id: string;
    readonly junctionNodeId: string;
    readonly phases: readonly SignalPhase[];
    readonly cycleSeconds: number;
    readonly movementConnectionIds?: readonly string[];
}

/** Explains why a signal plan cannot be safely evaluated. */
export type SignalPlanDiagnosticCode =
    | 'UNKNOWN_JUNCTION'
    | 'NO_MOVEMENTS'
    | 'EMPTY_PHASES'
    | 'DUPLICATE_PHASE_ID'
    | 'INVALID_DURATION'
    | 'INVALID_CYCLE'
    | 'UNKNOWN_MOVEMENT'
    | 'DUPLICATE_MOVEMENT'
    | 'CLEARANCE_HAS_PERMISSION'
    | 'CONFLICTING_MOVEMENTS'
    | 'MISSING_MOVEMENT_PERMISSION';

/** One deterministic signal-plan validation diagnostic. */
export interface SignalPlanDiagnostic {
    readonly code: SignalPlanDiagnosticCode;
    readonly message: string;
    readonly phaseId?: string;
    readonly connectionIds?: readonly string[];
}

/** Result of validating a fixed-time signal plan against the M6 graph. */
export type SignalPlanValidation =
    | {
          readonly status: 'valid';
          readonly plan: JunctionSignalPlan;
          readonly diagnostics: readonly [];
      }
    | {
          readonly status: 'rejected';
          readonly plan: JunctionSignalPlan;
          readonly diagnostics: readonly SignalPlanDiagnostic[];
      };

/** Pure derived state of one signal plan at a requested inspection time. */
export type SignalControllerState =
    | {
          readonly status: 'controlled';
          readonly junctionNodeId: string;
          readonly phaseId: string;
          readonly phaseKind: SignalPhaseKind;
          readonly cycleSeconds: number;
          readonly normalizedTimeSeconds: number;
          readonly permittedConnectionIds: readonly string[];
          readonly blockedConnectionIds: readonly string[];
      }
    | {
          readonly status: 'uncontrolled';
          readonly normalizedTimeSeconds: number;
          readonly permittedConnectionIds: readonly string[];
          readonly blockedConnectionIds: readonly [];
      }
    | {
          readonly status: 'invalid-time' | 'invalid-plan';
          readonly permittedConnectionIds: readonly [];
          readonly blockedConnectionIds: readonly [];
      };

/** Creates conservative fixed-time plans for supported T/X source junctions. */
export function createDefaultSignalPlans(
    graph: LaneGraph,
): Readonly<Record<string, JunctionSignalPlan>> {
    const junctionIds = getSignalJunctionIds(graph);
    return Object.fromEntries(
        junctionIds.flatMap((junctionNodeId) => {
            const plan = createDefaultSignalPlan(graph, junctionNodeId);
            return plan === undefined ? [] : [[junctionNodeId, plan]];
        }),
    );
}

/** Returns source junctions with at least two supported M6 movements. */
export function getSignalJunctionIds(graph: LaneGraph): readonly string[] {
    const movementCounts = new Map<string, number>();
    for (const connection of graph.connections) {
        movementCounts.set(
            connection.junctionNodeId,
            (movementCounts.get(connection.junctionNodeId) ?? 0) + 1,
        );
    }
    return [...movementCounts.entries()]
        .filter(([, count]) => count >= 2)
        .map(([junctionNodeId]) => junctionNodeId)
        .sort(compareIds);
}

/** Creates one exclusive movement phase plus clearance for a source junction. */
export function createDefaultSignalPlan(
    graph: LaneGraph,
    junctionNodeId: string,
): JunctionSignalPlan | undefined {
    const movementConnectionIds = graph.connections
        .filter((connection) => connection.junctionNodeId === junctionNodeId)
        .map((connection) => connection.id)
        .sort(compareIds);
    if (movementConnectionIds.length < 2) {
        return undefined;
    }
    const phases = movementConnectionIds.flatMap((connectionId, index) => [
        {
            id: `signal:${junctionNodeId}:phase:${index}:green`,
            kind: 'green' as const,
            durationSeconds: DEFAULT_GREEN_DURATION_SECONDS,
            permittedConnectionIds: [connectionId],
        },
        {
            id: `signal:${junctionNodeId}:phase:${index}:clearance`,
            kind: 'clearance' as const,
            durationSeconds: DEFAULT_CLEARANCE_DURATION_SECONDS,
            permittedConnectionIds: [],
        },
    ]);
    return {
        id: `signal:${junctionNodeId}`,
        junctionNodeId,
        phases,
        cycleSeconds: phases.reduce(
            (total, phase) => total + phase.durationSeconds,
            0,
        ),
        movementConnectionIds,
    };
}

/** Validates IDs, durations and conservative movement conflicts in a plan. */
export function validateJunctionSignalPlan(
    graph: LaneGraph,
    plan: JunctionSignalPlan,
): SignalPlanValidation {
    const diagnostics: SignalPlanDiagnostic[] = [];
    const graphMovementIds = graph.connections
        .filter(
            (connection) => connection.junctionNodeId === plan.junctionNodeId,
        )
        .map((connection) => connection.id)
        .sort(compareIds);
    const graphMovementSet = new Set(graphMovementIds);
    if (graphMovementIds.length === 0) {
        diagnostics.push({
            code: 'UNKNOWN_JUNCTION',
            message: `Junction '${plan.junctionNodeId}' has no M6 movements.`,
        });
    }
    if (plan.phases.length === 0) {
        diagnostics.push({
            code: 'EMPTY_PHASES',
            message: 'A signal plan must contain at least one phase.',
        });
    }
    validatePhaseIds(plan, diagnostics);
    const movementIds = plan.movementConnectionIds ?? phaseMovementIds(plan);
    validateMovementIds(movementIds, graphMovementSet, diagnostics);
    validatePhases(plan, graphMovementSet, diagnostics);
    const phaseDurationTotal = plan.phases.reduce(
        (total, phase) => total + phase.durationSeconds,
        0,
    );
    if (
        !Number.isFinite(plan.cycleSeconds) ||
        plan.cycleSeconds <= 0 ||
        plan.cycleSeconds > MAX_SIGNAL_CYCLE_SECONDS ||
        Math.abs(plan.cycleSeconds - phaseDurationTotal) > 1e-9
    ) {
        diagnostics.push({
            code: 'INVALID_CYCLE',
            message:
                'Cycle must equal positive phase durations and stay bounded.',
        });
    }
    for (const movementId of graphMovementIds) {
        if (
            !plan.phases.some((phase) =>
                phase.permittedConnectionIds.includes(movementId),
            )
        ) {
            diagnostics.push({
                code: 'MISSING_MOVEMENT_PERMISSION',
                message: `Movement '${movementId}' is not represented by a phase.`,
                connectionIds: [movementId],
            });
        }
    }
    return diagnostics.length === 0
        ? { status: 'valid', plan, diagnostics: [] }
        : { status: 'rejected', plan, diagnostics };
}

/** Evaluates a plan at a deterministic time without timers or wall-clock access. */
export function getSignalStateAtTime(
    plan: JunctionSignalPlan | undefined,
    timeSeconds: number,
    uncontrolledMovementIds: readonly string[] = [],
): SignalControllerState {
    if (!Number.isFinite(timeSeconds)) {
        return {
            status: 'invalid-time',
            permittedConnectionIds: [],
            blockedConnectionIds: [],
        };
    }
    if (plan === undefined) {
        return {
            status: 'uncontrolled',
            normalizedTimeSeconds: timeSeconds,
            permittedConnectionIds: [...uncontrolledMovementIds].sort(
                compareIds,
            ),
            blockedConnectionIds: [],
        };
    }
    if (!isValidPlanShape(plan)) {
        return {
            status: 'invalid-plan',
            permittedConnectionIds: [],
            blockedConnectionIds: [],
        };
    }
    const movementIds = plan.movementConnectionIds ?? phaseMovementIds(plan);
    const normalizedTimeSeconds = normalizeTime(timeSeconds, plan.cycleSeconds);
    let elapsedSeconds = 0;
    for (const phase of plan.phases) {
        const phaseEnd = elapsedSeconds + phase.durationSeconds;
        if (normalizedTimeSeconds < phaseEnd) {
            const permittedConnectionIds = [
                ...phase.permittedConnectionIds,
            ].sort(compareIds);
            return {
                status: 'controlled',
                junctionNodeId: plan.junctionNodeId,
                phaseId: phase.id,
                phaseKind: phase.kind,
                cycleSeconds: plan.cycleSeconds,
                normalizedTimeSeconds,
                permittedConnectionIds,
                blockedConnectionIds: movementIds.filter(
                    (id) => !permittedConnectionIds.includes(id),
                ),
            };
        }
        elapsedSeconds = phaseEnd;
    }
    return {
        status: 'invalid-plan',
        permittedConnectionIds: [],
        blockedConnectionIds: [],
    };
}

/** Returns a human-readable movement label without exposing raw IDs as primary text. */
export function describeSignalMovement(
    graph: LaneGraph,
    connectionId: string,
): string {
    const connection = graph.connections.find(
        (candidate) => candidate.id === connectionId,
    );
    if (connection === undefined) {
        return 'Unknown movement';
    }
    const fromLane = graph.lanes[connection.fromLaneId];
    const toLane = graph.lanes[connection.toLaneId];
    return `${capitalize(connection.turnKind)} from ${fromLane?.entryNodeId ?? '?'} to ${toLane?.exitNodeId ?? '?'}`;
}

function validatePhaseIds(
    plan: JunctionSignalPlan,
    diagnostics: SignalPlanDiagnostic[],
): void {
    const seen = new Set<string>();
    for (const phase of plan.phases) {
        if (seen.has(phase.id)) {
            diagnostics.push({
                code: 'DUPLICATE_PHASE_ID',
                message: `Phase '${phase.id}' is duplicated.`,
                phaseId: phase.id,
            });
        }
        seen.add(phase.id);
    }
}

function validateMovementIds(
    movementIds: readonly string[],
    graphMovementIds: ReadonlySet<string>,
    diagnostics: SignalPlanDiagnostic[],
): void {
    const seen = new Set<string>();
    for (const movementId of movementIds) {
        if (seen.has(movementId)) {
            diagnostics.push({
                code: 'DUPLICATE_MOVEMENT',
                message: `Movement '${movementId}' is duplicated.`,
                connectionIds: [movementId],
            });
        }
        if (!graphMovementIds.has(movementId)) {
            diagnostics.push({
                code: 'UNKNOWN_MOVEMENT',
                message: `Movement '${movementId}' is not part of the junction.`,
                connectionIds: [movementId],
            });
        }
        seen.add(movementId);
    }
}

function validatePhases(
    plan: JunctionSignalPlan,
    graphMovementIds: ReadonlySet<string>,
    diagnostics: SignalPlanDiagnostic[],
): void {
    for (const phase of plan.phases) {
        if (
            !Number.isFinite(phase.durationSeconds) ||
            phase.durationSeconds <= 0
        ) {
            diagnostics.push({
                code: 'INVALID_DURATION',
                message: `Phase '${phase.id}' must have a positive finite duration.`,
                phaseId: phase.id,
            });
        }
        if (
            phase.kind === 'clearance' &&
            phase.permittedConnectionIds.length > 0
        ) {
            diagnostics.push({
                code: 'CLEARANCE_HAS_PERMISSION',
                message: `Clearance phase '${phase.id}' cannot permit movements.`,
                phaseId: phase.id,
            });
        }
        const unknownIds = phase.permittedConnectionIds.filter(
            (connectionId) => !graphMovementIds.has(connectionId),
        );
        if (unknownIds.length > 0) {
            diagnostics.push({
                code: 'UNKNOWN_MOVEMENT',
                message: `Phase '${phase.id}' contains unknown movements.`,
                phaseId: phase.id,
                connectionIds: unknownIds,
            });
        }
        if (phase.permittedConnectionIds.length > 1) {
            diagnostics.push({
                code: 'CONFLICTING_MOVEMENTS',
                message:
                    'M7 uses conservative exclusive phases because M6 lacks proven connector geometry.',
                phaseId: phase.id,
                connectionIds: [...phase.permittedConnectionIds],
            });
        }
    }
}

function phaseMovementIds(plan: JunctionSignalPlan): readonly string[] {
    return [
        ...new Set(
            plan.phases.flatMap((phase) => phase.permittedConnectionIds),
        ),
    ].sort(compareIds);
}

function isValidPlanShape(plan: JunctionSignalPlan): boolean {
    return (
        plan.phases.length > 0 &&
        Number.isFinite(plan.cycleSeconds) &&
        plan.cycleSeconds > 0 &&
        plan.phases.every(
            (phase) =>
                Number.isFinite(phase.durationSeconds) &&
                phase.durationSeconds > 0,
        )
    );
}

function normalizeTime(timeSeconds: number, cycleSeconds: number): number {
    return ((timeSeconds % cycleSeconds) + cycleSeconds) % cycleSeconds;
}

function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

function compareIds(first: string, second: string): number {
    return first.localeCompare(second);
}
