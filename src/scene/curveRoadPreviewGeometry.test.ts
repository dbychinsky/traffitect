import { describe, expect, it } from 'vitest';
import { createRoadCorridorSamples } from '#/geometry/roadCorridorGeometry';
import { createCurveRoadPreviewGeometry } from './curveRoadPreviewGeometry';

describe('curve road preview geometry', () => {
    it('uses the same corridor samples and offsets as committed geometry', () => {
        const curve = {
            start: { x: 0, z: 0 },
            startControl: { x: 4, z: 0 },
            endControl: { x: 4, z: 0 },
            end: { x: 4, z: 4 },
        };
        const samples = createRoadCorridorSamples(
            { kind: 'cubic-bezier', curve },
            2,
        );
        const geometry = createCurveRoadPreviewGeometry(curve, 2);
        const positions = Array.from(geometry.getAttribute('position').array);

        expect(samples.status).toBe('valid');
        if (samples.status !== 'valid') {
            geometry.dispose();
            return;
        }

        expect(positions).toHaveLength(samples.samples.length * 6);
        expect(positions.slice(0, 6)).toEqual([
            samples.samples[0]!.left.x,
            0,
            samples.samples[0]!.left.z,
            samples.samples[0]!.right.x,
            0,
            samples.samples[0]!.right.z,
        ]);
        geometry.dispose();
    });
});
