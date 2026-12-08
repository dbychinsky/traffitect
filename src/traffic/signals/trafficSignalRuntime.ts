import type { LaneConnectionId } from '#/traffic/lanes/laneGraph';
import type {
    JunctionTrafficSignalController,
    TrafficSignalMovementPermissionKind,
    TrafficSignalPhase,
    TrafficSignalRightOnRedPolicy,
} from '#/traffic/signals/trafficSignalProgram';

export type TrafficSignalIndication = 'green' | 'yellow' | 'red';
export type TrafficSignalInterval = 'green' | 'yellow' | 'all-red';
const SIGNAL_TIME_PRECISION: number = 1_000_000_000;

export interface TrafficSignalSnapshot {
    readonly interval: TrafficSignalInterval;
    readonly phaseId: string;
    readonly phaseIndex: number;
    readonly remainingSeconds: number;
}

export interface TrafficSignalRuntimeState {
    readonly elapsedSeconds: number;
    readonly interval: TrafficSignalInterval;
    readonly phaseIndex: number;
}

/**
 * Advances one junction signal program only through explicit fixed-step time.
 */
export class TrafficSignalRuntime {
    private controller: JunctionTrafficSignalController;
    private phaseIndex: number = 0;
    private interval: TrafficSignalInterval = 'green';
    private elapsedSeconds: number = 0;
    private movementPermissionsByConnectionId: ReadonlyMap<
        LaneConnectionId,
        TrafficSignalMovementPermissionKind
    >;
    private movementRightOnRedPoliciesByConnectionId: ReadonlyMap<
        LaneConnectionId,
        TrafficSignalRightOnRedPolicy
    >;

    constructor(controller: JunctionTrafficSignalController) {
        this.controller = controller;
        this.movementPermissionsByConnectionId =
            createMovementPermissionLookup(controller);
        this.movementRightOnRedPoliciesByConnectionId =
            createMovementRightOnRedPolicyLookup(controller);
    }

    advance(seconds: number): void {
        if (
            !this.controller.enabled ||
            !Number.isFinite(seconds) ||
            seconds <= 0
        ) {
            return;
        }

        this.elapsedSeconds = normalizeSeconds(this.elapsedSeconds + seconds);
        let transitions: number = 0;
        while (
            this.elapsedSeconds + 1 / SIGNAL_TIME_PRECISION >=
            this.getIntervalDuration()
        ) {
            const duration: number = this.getIntervalDuration();
            if (duration <= 0) {
                this.transition();
            } else {
                this.elapsedSeconds = normalizeSeconds(
                    Math.max(0, this.elapsedSeconds - duration),
                );
                this.transition();
            }
            transitions += 1;
            if (transitions > this.controller.phases.length * 3 + 3) {
                const cycleDuration: number = this.getCycleDuration();
                if (!Number.isFinite(cycleDuration) || cycleDuration <= 0) {
                    this.elapsedSeconds = 0;
                    break;
                }
                this.elapsedSeconds = normalizeSeconds(
                    this.elapsedSeconds % cycleDuration,
                );
                transitions = 0;
            }
        }
    }

    replaceController(controller: JunctionTrafficSignalController): void {
        this.controller = controller;
        this.movementPermissionsByConnectionId =
            createMovementPermissionLookup(controller);
        this.movementRightOnRedPoliciesByConnectionId =
            createMovementRightOnRedPolicyLookup(controller);
        this.phaseIndex = Math.min(
            this.phaseIndex,
            Math.max(controller.phases.length - 1, 0),
        );
        this.interval = 'all-red';
        this.elapsedSeconds = 0;
    }

    getController(): JunctionTrafficSignalController {
        return this.controller;
    }

    getMovementPermission(
        connectionId: LaneConnectionId,
    ): TrafficSignalMovementPermissionKind {
        return (
            this.movementPermissionsByConnectionId.get(connectionId) ??
            'prohibited'
        );
    }

    /**
     * Returns a movement-specific right-on-red override, if configured.
     */
    getMovementRightOnRedPolicy(
        connectionId: LaneConnectionId,
    ): TrafficSignalRightOnRedPolicy | undefined {
        return this.movementRightOnRedPoliciesByConnectionId.get(connectionId);
    }

    createStateSnapshot(): TrafficSignalRuntimeState {
        return Object.freeze({
            elapsedSeconds: this.elapsedSeconds,
            interval: this.interval,
            phaseIndex: this.phaseIndex,
        });
    }

    restoreState(snapshot: TrafficSignalRuntimeState): void {
        if (
            snapshot.phaseIndex < 0 ||
            snapshot.phaseIndex >= this.controller.phases.length ||
            !Number.isFinite(snapshot.elapsedSeconds) ||
            snapshot.elapsedSeconds < 0
        ) {
            return;
        }
        this.phaseIndex = snapshot.phaseIndex;
        this.interval = snapshot.interval;
        this.elapsedSeconds = snapshot.elapsedSeconds;
    }

    getIndication(connectionId: LaneConnectionId): TrafficSignalIndication {
        if (!this.controller.enabled) {
            return 'green';
        }

        const phase: TrafficSignalPhase | undefined =
            this.controller.phases[this.phaseIndex];
        if (
            phase === undefined ||
            !phase.movementConnectionIds.includes(connectionId)
        ) {
            return 'red';
        }

        if (this.interval === 'green') {
            return 'green';
        }
        return this.interval === 'yellow' ? 'yellow' : 'red';
    }

    getSnapshot(): TrafficSignalSnapshot | null {
        if (!this.controller.enabled) {
            return null;
        }

        const phase: TrafficSignalPhase | undefined =
            this.controller.phases[this.phaseIndex];
        if (phase === undefined) {
            return null;
        }

        return Object.freeze({
            interval: this.interval,
            phaseId: phase.id,
            phaseIndex: this.phaseIndex,
            remainingSeconds: Math.max(
                0,
                this.getIntervalDuration() - this.elapsedSeconds,
            ),
        });
    }

    private getIntervalDuration(): number {
        const phase: TrafficSignalPhase | undefined =
            this.controller.phases[this.phaseIndex];
        if (phase === undefined) {
            return Number.POSITIVE_INFINITY;
        }

        switch (this.interval) {
            case 'green':
                return phase.greenSeconds;
            case 'yellow':
                return this.controller.yellowSeconds;
            case 'all-red':
                return this.controller.allRedSeconds;
        }
    }

    private getCycleDuration(): number {
        return this.controller.phases.reduce(
            (duration, phase) =>
                duration +
                phase.greenSeconds +
                this.controller.yellowSeconds +
                this.controller.allRedSeconds,
            0,
        );
    }

    private transition(): void {
        switch (this.interval) {
            case 'green':
                this.interval = 'yellow';
                return;
            case 'yellow':
                this.interval = 'all-red';
                return;
            case 'all-red':
                this.phaseIndex =
                    (this.phaseIndex + 1) % this.controller.phases.length;
                this.interval = 'green';
        }
    }
}

function createMovementPermissionLookup(
    controller: JunctionTrafficSignalController,
): ReadonlyMap<LaneConnectionId, TrafficSignalMovementPermissionKind> {
    if (controller.movementPermissions !== undefined) {
        return new Map(
            controller.movementPermissions.map(({ connectionId, kind }) => [
                connectionId,
                kind,
            ]),
        );
    }

    return new Map(
        controller.phases.flatMap((phase) =>
            phase.movementConnectionIds.map(
                (
                    connectionId,
                ): [LaneConnectionId, TrafficSignalMovementPermissionKind] => [
                    connectionId,
                    'protected',
                ],
            ),
        ),
    );
}

function createMovementRightOnRedPolicyLookup(
    controller: JunctionTrafficSignalController,
): ReadonlyMap<LaneConnectionId, TrafficSignalRightOnRedPolicy> {
    const policies: Map<LaneConnectionId, TrafficSignalRightOnRedPolicy> =
        new Map();
    for (const permission of controller.movementPermissions ?? []) {
        const rightOnRedPolicy: TrafficSignalRightOnRedPolicy | undefined =
            permission.rightOnRedPolicy;
        if (rightOnRedPolicy !== undefined) {
            policies.set(permission.connectionId, rightOnRedPolicy);
        }
    }
    return policies;
}

function normalizeSeconds(seconds: number): number {
    return Math.round(seconds * SIGNAL_TIME_PRECISION) / SIGNAL_TIME_PRECISION;
}
