import type { BufferGeometry } from 'three';
import { LETTER_STROKES } from '#/scene/models/letterStrokes';
import { box, getModelDetail, type Vector } from '#/scene/models/modelParts';

type Parts = readonly BufferGeometry[];

/**
 * Creates a text in a surface that faces negative z. It is readable from the
 * front and fits into a width.
 */
export function createLettering(
    text: string,
    [x, y, z]: Vector,
    maximumWidth: number,
    color: string,
): Parts {
    if (getModelDetail() === 2) return [];

    const widthInUnits: number = text.length * 3.5 - 1.5;
    const unit: number = Math.min(0.018, maximumWidth / widthInUnits);
    const advance: number = unit * 3.5;
    const width: number = widthInUnits * unit;
    // A thinner stroke would disappear in the distant model.
    const stroke: number = unit * (getModelDetail() === 0 ? 0.55 : 0.75);

    return [...text].flatMap((letter, index) =>
        LETTER_STROKES[letter].flatMap((line) =>
            line.slice(1).map(([toRight, toUp], item) => {
                const [fromRight, fromUp] = line[item];
                const right: number = (toRight - fromRight) * unit;
                const up: number = (toUp - fromUp) * unit;
                const middle: number =
                    index * advance + ((fromRight + toRight) / 2) * unit;

                // The reader looks along positive z, so right is negative x.
                return box(
                    color,
                    [Math.hypot(right, up) + stroke, stroke, 0.012],
                    [0, 0, 0],
                    Math.atan2(up, -right),
                ).translate(
                    x + width / 2 - middle,
                    y + ((fromUp + toUp) / 2 - 2) * unit,
                    // Only a thin edge stands out, so no shadow lifts it off.
                    z + 0.002,
                );
            }),
        ),
    );
}
