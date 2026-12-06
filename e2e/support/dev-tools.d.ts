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
}

interface E2ETraffitectDevTools {
    readonly exportNetwork: () => string;
    readonly projectRoadPoint: (point: E2ERoadPoint) => E2EScreenPoint | null;
    readonly inspectRoadEditor: () => E2ERoadEditorSnapshot;
    readonly inspectRoadNetwork: () => E2ERoadNetworkSnapshot;
}

interface Window {
    traffitect?: E2ETraffitectDevTools;
}
