import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import {
    renderGroundOcclusion,
    type GroundOccluder,
} from '#/scene/surfaces/groundOcclusion';

interface GroundOcclusionMapProps {
    readonly occluders: readonly GroundOccluder[];
}

/** Updates the contact shade of the ground when the objects of a map change. */
export function GroundOcclusionMap({
    occluders,
}: GroundOcclusionMapProps): null {
    const renderer = useThree((state) => state.gl);
    useEffect(() => {
        const { dispose } = renderGroundOcclusion(renderer, occluders);

        return dispose;
    }, [occluders, renderer]);

    return null;
}
