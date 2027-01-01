import type { ReactElement } from 'react';
import type { Asset, AssetModel } from '#/assetGallery/registry/assetTypes';
import type { AssetPreviewOptions } from '#/assetGallery/stage/assetPreviewOptions';
import { PlantPreview } from '#/assetGallery/stage/PlantPreview';
import { RoadPreview, RoadsidePreview } from '#/assetGallery/stage/RoadPreview';
import { SignPreview } from '#/assetGallery/stage/SignPreview';
import { VehiclePreview } from '#/assetGallery/stage/VehiclePreview';
import type { LodModel } from '#/scene/lod/lodModel';
import { miniatureMaterial } from '#/scene/models/modelParts';
import { parkingAsphaltMaterial } from '#/scene/scenery/parkingAsphaltMaterial';
import { WindFlag } from '#/scene/scenery/WindFlag';
import { WorkZoneObjectModel } from '#/scene/roadService/workZone/WorkZoneObjectModel';
import { TrafficSignalHead } from '#/scene/roads/TrafficSignalMeshes';
import {
    SIGNAL_HEAD_HEIGHT,
    type TrafficSignalPlacement,
} from '#/traffic/signals/trafficSignalPlacement';

interface AssetPreviewProps {
    readonly asset: Asset;
    readonly options: AssetPreviewOptions;
}

/** Renders one asset with the geometry and the materials of the game. */
export function AssetPreview({
    asset: { model },
    options,
}: AssetPreviewProps): ReactElement {
    switch (model.kind) {
        case 'lod':
            return <LodModelPreview model={model} options={options} />;
        case 'plant':
            return (
                <group scale={model.getScale(options.variant)}>
                    <PlantPreview
                        level={options.level}
                        model={model.getModel(options.variant)}
                        tone={model.getTone(options.variant)}
                    />
                </group>
            );
        case 'road':
            return <RoadPreview createNetwork={model.createNetwork} />;
        case 'roadside':
            return (
                <RoadsidePreview
                    createNetwork={model.createNetwork}
                    treatment={model.treatment}
                />
            );
        case 'sign':
            return <SignPreview level={options.level} sign={model.sign} />;
        case 'signal':
            return <SignalPreview indication={model.indication} />;
        case 'vehicle':
            return <VehiclePreview model={model} options={options} />;
        case 'work-zone':
            return <WorkZoneObjectModel kind={model.object} />;
    }
}

function LodModelPreview({
    model: { getModel, getScale, getAsphaltModel, flagpole, flagMount },
    options: { level, variant },
}: {
    readonly model: Extract<AssetModel, { kind: 'lod' }>;
    readonly options: AssetPreviewOptions;
}): ReactElement {
    const { levels, plants }: LodModel = getModel(variant);
    const asphalt = getAsphaltModel?.(variant);

    return (
        <group scale={getScale?.(variant) ?? 1}>
            <mesh
                castShadow
                dispose={null}
                geometry={levels[level]}
                material={miniatureMaterial}
                receiveShadow
            />
            {asphalt ? (
                <mesh
                    geometry={asphalt.levels[level]}
                    material={parkingAsphaltMaterial}
                    receiveShadow
                    dispose={null}
                />
            ) : null}
            {plants ? <PlantPreview level={level} model={plants} /> : null}
            {flagpole ? (
                <WindFlag
                    position={flagpole}
                    mount={flagMount}
                    level={level}
                    isAnimated={false}
                />
            ) : null}
        </group>
    );
}

const SIGNAL_NODE_ID: string = 'asset-gallery-signal';
/** Length of the arm between the pole and the signal head. */
const SIGNAL_ARM_LENGTH: number = 0.45;

/** Shows a signal head on its mast. A signal without a program is red. */
function SignalPreview({
    indication,
}: Pick<Extract<AssetModel, { kind: 'signal' }>, 'indication'>): ReactElement {
    const origin = { x: 0, z: 0 };
    const placement: TrafficSignalPlacement = {
        connectionId: '',
        connectionIds: [],
        headId: SIGNAL_NODE_ID,
        headPosition: { ...origin, y: SIGNAL_HEAD_HEIGHT },
        indication,
        isEnabled: true,
        isRedCircular: false,
        isStopLinePrimary: false,
        isSupportPrimary: true,
        movement: indication === 'circular' ? 'straight' : indication,
        nodeId: SIGNAL_NODE_ID,
        polePosition: { x: SIGNAL_ARM_LENGTH, z: 0 },
        rotationY: 0,
        stopLineEnd: origin,
        stopLineStart: origin,
        supportDiagnostic: null,
    };

    return (
        <TrafficSignalHead
            controller={{
                allRedSeconds: 0,
                enabled: true,
                nodeId: SIGNAL_NODE_ID,
                phases: [],
                yellowSeconds: 0,
            }}
            placement={placement}
        />
    );
}
