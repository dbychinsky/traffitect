import { useMemo, type ComponentProps, type ReactElement } from 'react';
import type { AssetSign } from '#/assetGallery/registry/assetTypes';
import { resolveTrafficSignPresentation } from '#/config/regions/trafficSignPresentation';
import { TRAFFIC_SIGN_DIMENSIONS } from '#/roads/trafficSignDimensions';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import { miniatureMaterial } from '#/scene/models/modelParts';
import { TrafficSignMeshes } from '#/scene/roads/TrafficSignMeshes';
import {
    getPedestrianSignModels,
    getSpeedLimitSignModels,
    getTrafficSignModels,
    signFaceMaterial,
    type SignModels,
} from '#/scene/roads/trafficSignModels';

const STANDARD_ID = 'US';

/** Every sign stands at the origin and faces the positive z axis. */
const POSE = {
    headingRadians: -Math.PI / 2,
    id: 'asset-gallery-sign',
    nodeId: '',
    position: { x: 0, z: 0 },
    segmentId: '',
} as const;

interface SignPreviewProps {
    readonly level: DetailLevel;
    readonly sign: AssetSign;
}

/** Renders one road sign, with real text at level 0. */
export function SignPreview({ level, sign }: SignPreviewProps): ReactElement {
    const signs = useMemo(() => createSignProps(sign), [sign]);
    const models: SignModels | null = level === 0 ? null : getModels(sign);
    if (models === null) {
        return (
            <TrafficSignMeshes
                hoveredApproach={null}
                signs={[]}
                standardId={STANDARD_ID}
                {...signs}
            />
        );
    }

    return (
        <group scale={TRAFFIC_SIGN_DIMENSIONS.scale}>
            <mesh
                dispose={null}
                geometry={models.face.levels[level]}
                material={signFaceMaterial}
            />
            <mesh
                castShadow
                dispose={null}
                geometry={models.post.levels[level]}
                material={miniatureMaterial}
            />
        </group>
    );
}

function createSignProps(
    sign: AssetSign,
): Partial<ComponentProps<typeof TrafficSignMeshes>> {
    switch (sign.type) {
        case 'lane-use':
            return { laneUseControlSigns: [{ ...POSE, ...sign.sign }] };
        case 'pedestrian':
            return {
                pedestrianSigns: [
                    { ...POSE, crosswalkId: '', direction: { x: 0, z: -1 } },
                ],
            };
        case 'speed-limit':
            return {
                speedLimitSigns: [
                    { ...POSE, size: sign.size, speedLimit: sign.speedLimit },
                ],
            };
        default:
            return { signs: [{ ...POSE, type: sign.type }] };
    }
}

/** Returns null for a sign that has only one geometry. */
function getModels(sign: AssetSign): SignModels | null {
    switch (sign.type) {
        case 'lane-use':
            return null;
        case 'pedestrian':
            return getPedestrianSignModels();
        case 'speed-limit':
            return getSpeedLimitSignModels(sign.size);
        default:
            return getTrafficSignModels(
                resolveTrafficSignPresentation(STANDARD_ID, sign.type),
            );
    }
}
