/** Ordered source-node selections used by the route editor controls. */
export interface RouteNodeSelection {
    readonly originNodeId?: string;
    readonly waypointNodeIds: readonly string[];
    readonly destinationNodeId?: string;
}

/** Returns an empty route selection without shared mutable arrays. */
export function createEmptyRouteNodeSelection(): RouteNodeSelection {
    return { waypointNodeIds: [] };
}

/** Extends the user control-point sequence with one source node. */
export function extendRouteNodeSelection(
    selection: RouteNodeSelection,
    nodeId: string,
): RouteNodeSelection {
    if (selection.originNodeId === undefined) {
        return { ...selection, originNodeId: nodeId };
    }
    if (selection.destinationNodeId === undefined) {
        return { ...selection, destinationNodeId: nodeId };
    }
    return {
        ...selection,
        waypointNodeIds: [
            ...selection.waypointNodeIds,
            selection.destinationNodeId,
        ],
        destinationNodeId: nodeId,
    };
}

/** Counts source nodes deliberately selected by the user for a route. */
export function routeControlPointCount(selection: RouteNodeSelection): number {
    return (
        (selection.originNodeId === undefined ? 0 : 1) +
        selection.waypointNodeIds.length +
        (selection.destinationNodeId === undefined ? 0 : 1)
    );
}
