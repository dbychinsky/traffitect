interface E2ERoadPoint {
    readonly x: number;
    readonly z: number;
}

interface E2EScreenPoint {
    readonly x: number;
    readonly y: number;
}

interface E2EDepotSnapshot {
    readonly driveways: readonly {
        readonly kind: string;
        readonly segmentId: string;
    }[];
    readonly id: string;
    readonly position: E2ERoadPoint;
    readonly rotationRadians: number;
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
        readonly index: number;
        readonly centerline: readonly E2ERoadPoint[];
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
    readonly destination: {
        readonly distance: number;
        readonly laneId: string;
    } | null;
    readonly path: {
        readonly id: string;
        readonly kind: 'lane' | 'connection';
    } | null;
    readonly laneChange: {
        readonly direction: 'left' | 'right';
        readonly phase: 'signaling' | 'executing';
        readonly sourceLaneId: string;
        readonly targetLaneId: string;
    } | null;
    readonly laneChangeRejection: string | null;
    readonly trafficDistributionDecision: string | null;
    readonly mandatoryTurnIntent: {
        readonly destination?: {
            readonly distance: number;
            readonly laneId: string;
        };
        readonly steps: readonly {
            readonly id: string;
            readonly kind: 'lane' | 'connection';
        }[];
    } | null;
    readonly overtakingPhase: 'passing' | 'returning' | 'cooldown' | null;
    readonly position: E2ERoadPoint | null;
    readonly progress: number;
    readonly speed: number;
}

interface E2EVehicleLaneOccupancy {
    readonly laneId: string;
    readonly centerDistance: number;
    readonly startDistance: number;
    readonly endDistance: number;
}

type E2EVehicleLaneOccupancyResult =
    | {
          readonly vehicleId: string;
          readonly success: true;
          readonly occupancies: readonly E2EVehicleLaneOccupancy[];
      }
    | {
          readonly vehicleId: string;
          readonly success: false;
          readonly reason: string;
          readonly laneId: string | null;
      };

type E2ELaneChangeCause =
    | 'manual'
    | 'mandatory-turn'
    | 'overtaking'
    | 'overtaking-return'
    | 'traffic-distribution';

interface E2ELaneChangeRecord {
    readonly vehicleId: string;
    readonly cause: E2ELaneChangeCause;
    readonly sourceLaneId: string;
    readonly targetLaneId: string;
    readonly requestedAtSeconds: number;
    readonly finishedAtSeconds: number | null;
    readonly outcome: 'active' | 'cancelled' | 'completed';
    readonly reason: string | null;
}

interface E2ELaneChangeStatistics {
    readonly countsByCause: Readonly<
        Record<
            E2ELaneChangeCause,
            {
                readonly requested: number;
                readonly completed: number;
                readonly cancelled: number;
            }
        >
    >;
    readonly records: readonly E2ELaneChangeRecord[];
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
    readonly completedVehicles: readonly {
        readonly id: string;
        readonly pathId: string | null;
    }[];
    readonly laneChangeStatistics: E2ELaneChangeStatistics;
    readonly conflictingConnectionPairs: readonly {
        readonly firstConnectionId: string;
        readonly nodeId: string;
        readonly secondConnectionId: string;
    }[];
    readonly laneOccupancies: readonly E2EVehicleLaneOccupancyResult[];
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

interface E2EVehiclePerformanceSample {
    readonly activeVehicleCount: number;
    readonly drawCalls: number;
    readonly generatorMilliseconds: number;
    readonly meshMilliseconds: number;
    readonly renderLoopMilliseconds: number;
    readonly simulationMilliseconds: number;
    readonly triangles: number;
    readonly vehicleSystemMilliseconds: number;
}

interface E2EVehiclePerformanceSnapshot {
    readonly enabled: boolean;
    readonly sampleCount: number;
    readonly samples: readonly E2EVehiclePerformanceSample[];
}

interface E2EVehiclePerformanceControls {
    readonly snapshot: () => E2EVehiclePerformanceSnapshot;
    readonly start: () => void;
    readonly stop: () => void;
}

interface E2ETraffitectDevTools {
    readonly exportNetwork: () => string;
    readonly projectRoadPoint: (point: E2ERoadPoint) => E2EScreenPoint | null;
    readonly inspectDepots: () => readonly E2EDepotSnapshot[];
    readonly inspectRoadEditor: () => E2ERoadEditorSnapshot;
    readonly inspectRoadNetwork: () => E2ERoadNetworkSnapshot;
    readonly inspectTrafficSession: () => E2ETrafficSessionSnapshot | null;
}

interface Window {
    traffitect?: E2ETraffitectDevTools;
    __traffitectPerformance?: E2EVehiclePerformanceControls;
}
