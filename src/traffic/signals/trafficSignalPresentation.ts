import type { TrafficSignalSnapshot } from '#/traffic/signals/trafficSignalRuntime';

const listeners: Set<() => void> = new Set();
const snapshotsByNodeId: Map<string, TrafficSignalSnapshot> = new Map();
const EMPTY_SNAPSHOT_KEY: string = 'inactive';

export function getTrafficSignalPresentationSnapshot(
    nodeId: string,
): TrafficSignalSnapshot | null {
    return snapshotsByNodeId.get(nodeId) ?? null;
}

export function subscribeToTrafficSignalPresentation(
    listener: () => void,
): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function publishTrafficSignalPresentation(
    nodeId: string,
    snapshot: TrafficSignalSnapshot | null,
): void {
    const previous: TrafficSignalSnapshot | undefined =
        snapshotsByNodeId.get(nodeId);
    if (snapshot === null) {
        if (previous === undefined) {
            return;
        }
        snapshotsByNodeId.delete(nodeId);
        notifyListeners();
        return;
    }

    if (getDisplayKey(previous) === getDisplayKey(snapshot)) {
        return;
    }
    snapshotsByNodeId.set(nodeId, snapshot);
    notifyListeners();
}

export function clearTrafficSignalPresentation(): void {
    if (snapshotsByNodeId.size === 0) {
        return;
    }
    snapshotsByNodeId.clear();
    notifyListeners();
}

function getDisplayKey(
    snapshot: TrafficSignalSnapshot | null | undefined,
): string {
    return snapshot === null || snapshot === undefined
        ? EMPTY_SNAPSHOT_KEY
        : `${snapshot.phaseIndex}|${snapshot.interval}|${Math.ceil(snapshot.remainingSeconds)}`;
}

function notifyListeners(): void {
    for (const listener of listeners) {
        listener();
    }
}
