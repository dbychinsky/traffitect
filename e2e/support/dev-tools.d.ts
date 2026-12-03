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
}

interface Window {
    traffitect?: E2ETraffitectDevTools;
}
