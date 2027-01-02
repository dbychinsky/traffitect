import type { BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
    hull,
} from '#/scene/models/modelParts';
import { createAwning } from '#/scene/scenery/buildingGeometry';
import { createMetalAwning } from '#/scene/scenery/localShopDetails';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Different roofs above the windows of small shops. They hang on a wall that
 * faces negative z at zero, and a height gives their lower edge.
 */

type Parts = readonly BufferGeometry[];

/** Names the shape of an awning. */
export type AwningKind = 'canopy' | 'metal' | 'round' | 'scallops';

const { sceneryTrim: TRIM, serviceMetal: METAL } = sceneColors;

const SCALLOP_WIDTH: number = 0.085;
/** Strips that form the curve of a round awning. */
const CURVE_STEPS: number = 5;

/** Creates an awning of a given kind in two colours. */
export function createShopAwning(
    kind: AwningKind,
    [color, accent]: readonly [color: string, accent: string],
    [x, y]: readonly [x: number, y: number],
    width: number,
): Parts {
    switch (kind) {
        case 'canopy':
            return createFlatCanopy([color, accent], [x, y], width);
        case 'metal':
            return createMetalAwning(color, [x, y + 0.03], width);
        case 'round':
            return createRoundAwning([color, accent], [x, y], width);
        case 'scallops':
            return createScallopedAwning([color, accent], [x, y], width);
    }
}

/** Creates a thin roof of steel that hangs on rods. */
function createFlatCanopy(
    [color, accent]: readonly [string, string],
    [x, y]: readonly [number, number],
    width: number,
): Parts {
    const depth: number = 0.24;

    return [
        block(color, [width, 0.05, depth], [x, y + 0.025, -depth / 2]),
        box(
            accent,
            [width + 0.006, 0.014, depth + 0.004],
            [x, y + 0.026, -depth / 2],
        ),
        ...[-1, 1].map((side) =>
            box(METAL, [0.01, 0.01, depth], [0, 0, 0])
                .rotateX(0.5)
                .translate(
                    x + side * (width / 2 - 0.07),
                    y + 0.11,
                    0.02 - depth / 2,
                ),
        ),
    ];
}

/** Creates an awning of cloth over curved hoops, with a light edge. */
function createRoundAwning(
    [color, accent]: readonly [string, string],
    [x, y]: readonly [number, number],
    width: number,
): Parts {
    const depth: number = 0.25;
    const height: number = 0.13;
    const steps: number = getModelDetail() === 0 ? CURVE_STEPS : 2;
    const reach = (step: number): number =>
        depth * Math.cos((step / steps) * (Math.PI / 2)) + 0.012;
    const rise = (step: number): number =>
        height * Math.sin((step / steps) * (Math.PI / 2));

    return [
        ...Array.from({ length: steps }, (_, step) =>
            hull(
                color,
                { maxX: reach(step), minX: 0, width, y: rise(step) },
                { maxX: reach(step + 1), minX: 0, width, y: rise(step + 1) },
                0.003,
            )
                .rotateY(Math.PI / 2)
                .translate(x, y + 0.02, 0),
        ),
        box(accent, [width, 0.03, 0.012], [x, y + 0.012, -depth - 0.008]),
    ];
}

/** Creates an awning with a scalloped edge in two colours. */
function createScallopedAwning(
    [color, accent]: readonly [string, string],
    [x, y]: readonly [number, number],
    width: number,
): Parts {
    const depth: number = 0.25;
    const count: number = Math.round(width / SCALLOP_WIDTH);
    const step: number = width / count;

    return [
        createAwning(color, [x, y + 0.055, 0], width, depth),
        ...(getModelDetail() === 2
            ? []
            : Array.from({ length: count }, (_, index) => {
                  const tone: string = index % 2 === 0 ? accent : color;
                  const scallopX: number =
                      x + ((index + 0.5) / count - 0.5) * width;

                  return [
                      box(
                          tone,
                          [step, 0.03, 0.012],
                          [scallopX, y + 0.018, 0.006 - depth],
                      ),
                      cylinder(tone, step / 2, 0.012, [0, 0, 0], 8)
                          .scale(1, 0.7, 1)
                          .translate(scallopX, y + 0.004, 0.006 - depth),
                  ];
              }).flat()),
        box(TRIM, [width, 0.012, 0.016], [x, y + 0.135, -0.02]),
    ];
}
