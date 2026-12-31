import type { BufferGeometry } from 'three';
import { box, getModelDetail } from '#/scene/models/modelParts';
import { createLettering } from '#/scene/scenery/signLettering';
import type { BusinessArea } from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

type Parts = readonly BufferGeometry[];

/** Creates the Farm Supply sign with a stylized ear of wheat. */
export function createFarmSupplySign(): Parts {
    return [
        box(sceneColors.sceneryWoodDark, [1.5, 0.21, 0.05], [0, 0.94, -0.04]),
        box(
            sceneColors.sceneryCanvasGreen,
            [1.42, 0.16, 0.06],
            [0, 0.94, -0.05],
        ),
        ...createLettering(
            'FARM SUPPLY',
            [-0.08, 0.94, -0.087],
            1.03,
            sceneColors.sceneryTrim,
        ),
        box(
            sceneColors.sceneryCropGold,
            [0.015, 0.12, 0.015],
            [0.57, 0.94, -0.09],
        ),
        ...[-1, 1].flatMap((side) =>
            [0.91, 0.945, 0.98].map((y) =>
                box(
                    sceneColors.sceneryCropGold,
                    [0.045, 0.015, 0.016],
                    [0, 0, 0],
                    side * 0.5,
                ).translate(0.57 + side * 0.02, y, -0.09),
            ),
        ),
    ];
}

/** Adds subdued metal roof ribs, gutters, and downpipes to the store. */
export function createFarmRoofDetails(area: BusinessArea): Parts {
    const centerX: number = (area.left + area.right) / 2;
    const centerZ: number = (area.front + area.back) / 2 + 0.04;
    const span: number = area.right - area.left + 0.14;
    const angle: number = Math.atan2(0.36, span / 2);
    const offsets: readonly number[] =
        getModelDetail() === 0
            ? [-1.12, -0.8, -0.48, -0.16, 0.16, 0.48, 0.8, 1.12]
            : [-0.8, 0, 0.8];
    return [
        ...[-1, 1].flatMap((side) => [
            box(
                sceneColors.serviceMetal,
                [0.04, 0.04, area.back - area.front],
                [centerX + (side * span) / 2, 0.73, centerZ],
            ),
            box(
                sceneColors.serviceMetal,
                [0.035, 0.65, 0.035],
                [centerX + (side * span) / 2, 0.36, area.back],
            ),
            ...offsets.map((offset) =>
                box(
                    sceneColors.sceneryWoodDark,
                    [span / 2, 0.012, 0.016],
                    [0, 0, 0],
                )
                    .rotateZ(-side * angle)
                    .translate(
                        centerX + (side * span) / 4,
                        0.91,
                        centerZ + offset,
                    ),
            ),
        ]),
    ];
}
