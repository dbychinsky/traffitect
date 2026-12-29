import { useLayoutEffect, useMemo, type ReactElement } from 'react';
import { createRoadNetwork, type RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import type { RoadsideTreatment } from '#/roads/roadsideTreatment';
import { RoadNetwork as RoadNetworkMeshes } from '#/scene/roads/RoadNetwork';
import { RoadsideSurfaceMesh } from '#/scene/roads/RoadsideSurfaceMesh';
import { useRoadEditorStore } from '#/state/roadEditorStore';

interface RoadPreviewProps {
    readonly createNetwork: () => RoadNetwork;
}

/**
 * Renders a sample network with the road renderer of the game.
 *
 * That renderer reads the network of the editor. The gallery is a page of its
 * own, so its editor store never contains the map of the player.
 */
export function RoadPreview({ createNetwork }: RoadPreviewProps): ReactElement {
    const network: RoadNetwork = useMemo(
        () => createNetwork(),
        [createNetwork],
    );
    const isShown: boolean = useRoadEditorStore(
        (state) => state.network === network,
    );
    useLayoutEffect(() => {
        useRoadEditorStore.setState({ network });

        return () =>
            useRoadEditorStore.setState({ network: createRoadNetwork() });
    }, [network]);

    return isShown ? (
        <RoadNetworkMeshes isTrafficLocationsVisible={false} />
    ) : (
        <></>
    );
}

/** Renders only the band beside a road. */
export function RoadsidePreview({
    createNetwork,
    treatment,
}: RoadPreviewProps & {
    readonly treatment: RoadsideTreatment;
}): ReactElement {
    const layout = useMemo(
        () => createRoadRenderLayout(createNetwork()),
        [createNetwork],
    );

    return <RoadsideSurfaceMesh layout={layout} treatment={treatment} />;
}
