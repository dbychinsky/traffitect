interface E2ERoadPoint {
    readonly x: number;
    readonly z: number;
}

interface E2EScreenPoint {
    readonly x: number;
    readonly y: number;
}

interface E2ERoadEditorSnapshot {
    readonly selectedRoadProfile: string;
    readonly selectedRoadShape: 'straight' | 'curved';
    readonly draft: {
        readonly points: readonly E2ERoadPoint[];
        readonly profile: string;
        readonly previewPoint: E2ERoadPoint | null;
        readonly isPreviewValid: boolean | null;
    } | null;
    readonly segments: readonly {
        readonly id: string;
        readonly profile: string;
    }[];
}

interface E2ELaneConnection {
    readonly id: string;
    readonly sourceLaneId: string;
    readonly targetLaneId: string;
    readonly nodeId: string;
    readonly movement: 'straight' | 'left' | 'right';
}

interface E2ERoadNetworkSnapshot {
    readonly nodes: readonly {
        readonly id: string;
        readonly point: E2ERoadPoint;
    }[];
    readonly segments: readonly {
        readonly id: string;
        readonly startNodeId: string;
        readonly endNodeId: string;
        readonly profile: string;
        readonly controlPoint: E2ERoadPoint | null;
    }[];
    readonly lanes: readonly {
        readonly id: string;
        readonly segmentId: string;
        readonly direction: 'forward' | 'backward';
        readonly startNodeId: string;
        readonly endNodeId: string;
    }[];
    readonly candidateConnections: readonly E2ELaneConnection[];
    readonly connections: readonly E2ELaneConnection[];
    readonly trajectoryIssues: readonly {
        readonly connectionId: string;
        readonly reason: string;
    }[];
    readonly unavailableMovementConfigurationOwnerKeys: readonly string[];
    readonly unavailableExplicitConnectionKeys: readonly string[];
}

interface E2EExportedRoadNetwork {
    readonly segments: readonly {
        readonly id: string;
        readonly profile: string;
    }[];
    readonly trafficSignalControllers?: readonly {
        readonly nodeId: string;
        readonly yellowSeconds: number;
        readonly allRedSeconds: number;
        readonly phases: readonly {
            readonly greenSeconds: number;
            readonly movementConnectionIds: readonly string[];
        }[];
        readonly movementPermissions?: readonly {
            readonly connectionId: string;
            readonly kind: 'protected' | 'permissive' | 'prohibited';
        }[];
    }[];
    readonly trafficSigns?: readonly {
        readonly id: string;
        readonly nodeId: string;
        readonly segmentId: string;
        readonly type: 'stop' | 'yield';
    }[];
    readonly markingConfiguration?: {
        readonly segmentCrosswalks?: readonly {
            readonly distanceAlongSegment: number;
            readonly id: string;
            readonly segmentId: string;
        }[];
        readonly longitudinalMarkings?: readonly {
            readonly boundary: string;
            readonly pattern: string;
            readonly role: string;
            readonly segmentId: string;
        }[];
        readonly laneMovements?: readonly {
            readonly allowedMovements?: readonly (
                'left' | 'straight' | 'right'
            )[];
            readonly arrowVisibility: 'hidden' | 'visible';
            readonly direction: 'forward' | 'backward';
            readonly laneIndex: number;
            readonly mode: string;
            readonly nodeId: string;
            readonly segmentId: string;
        }[];
        readonly pavementWords?: readonly {
            readonly distanceAlongSegment: number;
            readonly direction: 'forward' | 'backward';
            readonly id: string;
            readonly laneIndex: number;
            readonly segmentId: string;
            readonly templateId: string;
        }[];
    };
}

interface E2ETrafficVehicle {
    readonly id: string;
    readonly movementState: 'running' | 'paused' | 'completed' | 'unavailable';
    readonly path: {
        readonly id: string;
        readonly kind: 'lane' | 'connection';
    } | null;
    readonly position: E2ERoadPoint | null;
    readonly progress: number;
    readonly speed: number;
}

interface E2ETrafficSessionSnapshot {
    readonly activeVehicles: readonly E2ETrafficVehicle[];
    readonly blockingDiagnostics: {
        readonly blockedVehicleIds: readonly string[];
        readonly blockingDependencies: readonly {
            readonly vehicleId: string;
            readonly dependencies: readonly {
                readonly blockerId: string;
                readonly reason: string;
            }[];
        }[];
        readonly deadlockedVehicleIds: readonly string[];
        readonly deadlockGroups: readonly {
            readonly vehicleIds: readonly string[];
            readonly durationSeconds: number;
        }[];
        readonly movingVehicleIds: readonly string[];
        readonly waitingVehicleIds: readonly string[];
    };
    readonly completedRouteCount: number;
    readonly conflictingConnectionPairs: readonly {
        readonly firstConnectionId: string;
        readonly nodeId: string;
        readonly secondConnectionId: string;
    }[];
    readonly junctionMetrics: {
        readonly blockedExitAdmissionDenials: number;
        readonly successfulJunctionExits: number;
        readonly totalJunctionAdmissions: number;
    };
    readonly lastSpawnAttemptReason: string | null;
    readonly observedConnectionIds: readonly string[];
    readonly simulationTimeSeconds: number;
    readonly spawnAttemptCount: number;
    readonly spawnedVehicleIds: readonly string[];
    readonly scenarioDemand: {
        readonly blockedSpawnAttempts: number;
        readonly completedTrips: number;
        readonly pendingLimitRejectedTrips: number;
        readonly pendingTrips: number;
        readonly relationships: readonly {
            readonly blockedSpawnAttempts: number;
            readonly completedTrips: number;
            readonly pendingLimitRejectedTrips: number;
            readonly pendingTrips: number;
            readonly relationshipId: string;
            readonly requestedTrips: number;
            readonly spawnedTrips: number;
            readonly unavailableRouteAttempts: number;
        }[];
        readonly requestedTrips: number;
        readonly spawnedTrips: number;
    } | null;
    readonly status: string;
}

interface E2ETraffitectDevTools {
    readonly exportNetwork: () => string;
    readonly projectRoadPoint: (point: E2ERoadPoint) => E2EScreenPoint | null;
    readonly inspectRoadEditor: () => E2ERoadEditorSnapshot;
    readonly inspectRoadNetwork: () => E2ERoadNetworkSnapshot;
    readonly inspectTrafficSession: () => E2ETrafficSessionSnapshot | null;
}

interface Window {
    traffitect?: E2ETraffitectDevTools;
}
