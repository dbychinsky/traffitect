import { PlaneGeometry, type BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
    paint,
} from '#/scene/models/modelParts';
import { createLettering } from '#/scene/scenery/signLettering';
import type { BusinessArea } from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

type Parts = readonly BufferGeometry[];

/** Adds shingle courses, eaves and gutters to the restaurant's pitched roof. */
export function createRestaurantRoofDetails(area: BusinessArea): Parts {
    const length: number = area.right - area.left + 0.16;
    const span: number = area.back - area.front + 0.24;
    const x: number = (area.left + area.right) / 2;
    const z: number = (area.front + area.back) / 2;
    const eaves: number = 0.62;
    const rise: number = 0.62;
    const half: number = span / 2;
    const level = getModelDetail();
    const rows: number = level === 0 ? 7 : level === 1 ? 3 : 0;
    return [
        ...[-1, 1].flatMap((side) => [
            box(
                sceneColors.sceneryWoodDark,
                [length, 0.045, 0.06],
                [x, eaves - 0.015, z + side * half],
            ),
            box(
                sceneColors.serviceMetal,
                [length, 0.035, 0.045],
                [x, eaves + 0.005, z + side * (half + 0.025)],
            ),
            box(
                sceneColors.serviceMetal,
                [0.035, 0.55, 0.035],
                [area.left - 0.055, 0.31, z + side * (half + 0.025)],
            ),
            ...Array.from({ length: rows }, (_, index) => {
                const distance: number = ((index + 0.75) * half) / (rows + 1);
                return box(
                    sceneColors.sceneryWoodDark,
                    [length - 0.04, 0.012, 0.016],
                    [
                        x,
                        eaves + rise * (1 - distance / half) + 0.014,
                        z + side * distance,
                    ],
                );
            }),
            ...(level === 0
                ? Array.from({ length: 6 }, (_, row) => {
                      const distance: number = ((row + 1) * half) / 8;
                      return Array.from({ length: 8 }, (_, column) => {
                          const seamX: number =
                              x -
                              length / 2 +
                              0.17 +
                              column * 0.32 +
                              (row % 2) * 0.16;
                          return paint(
                              new PlaneGeometry(0.012, 0.11)
                                  .rotateX(
                                      -Math.PI / 2 +
                                          side * Math.atan(rise / half),
                                  )
                                  .translate(
                                      seamX,
                                      eaves +
                                          rise * (1 - distance / half) +
                                          0.017,
                                      z + side * distance,
                                  ),
                              sceneColors.sceneryWoodDark,
                          );
                      });
                  }).flat()
                : []),
        ]),
        box(
            sceneColors.sceneryWoodDark,
            [length, 0.05, 0.1],
            [x, eaves + rise + 0.015, z],
        ),
    ];
}

/** Adds rafters, post caps, and small lights under the restaurant porch roof. */
export function createRestaurantPorchDetails(
    area: BusinessArea,
    porchDepth: number,
    postXs: readonly number[],
): Parts {
    const width: number = area.right - area.left;
    const centerX: number = (area.left + area.right) / 2;
    const centerZ: number = area.front - porchDepth / 2;
    const outerZ: number = area.front - porchDepth + 0.04;
    const rafterDepth: number = porchDepth - 0.1;

    return [
        box(
            sceneColors.sceneryWoodDark,
            [width - 0.08, 0.035, 0.05],
            [centerX, 0.555, area.front - 0.02],
        ),
        ...postXs.flatMap((postX) => [
            box(
                sceneColors.sceneryWoodDark,
                [0.045, 0.035, rafterDepth],
                [postX, 0.555, centerZ],
            ),
            block(
                sceneColors.sceneryTrim,
                [0.085, 0.025, 0.085],
                [postX, 0.57, outerZ],
            ),
        ]),
        ...[1.05, 2.25].map((lightX) =>
            cylinder(
                sceneColors.sceneryTrim,
                0.025,
                0.014,
                [lightX, 0.565, centerZ],
                8,
                'y',
            ),
        ),
    ];
}

/** Creates the restaurant's warm coloured sign and a small burger emblem. */
export function createRestaurantSign(name: string): Parts {
    const text: string =
        name === 'FAMILY DINER' ? 'FAMILY DINER' : 'GRILL HOUSE';
    const burgerX: number = 0.36;
    return [
        box(sceneColors.sceneryWoodDark, [0.98, 0.2, 0.035], [0, 0.7, -0.035]),
        box(sceneColors.sceneryCanvasRed, [0.9, 0.15, 0.045], [0, 0.7, -0.045]),
        ...createLettering(
            text,
            [-0.08, 0.7, -0.073],
            0.65,
            sceneColors.policePanelWhite,
        ),
        cylinder(
            sceneColors.sceneryCropGold,
            0.066,
            0.015,
            [burgerX, 0.7, -0.075],
            12,
            'z',
        ),
        box(
            sceneColors.sceneryWoodDark,
            [0.105, 0.018, 0.018],
            [burgerX, 0.69, -0.087],
        ),
        box(
            sceneColors.foliageLight,
            [0.1, 0.01, 0.02],
            [burgerX, 0.706, -0.088],
        ),
    ];
}

/** Adds a menu board, planters and a small open sign near the porch. */
export function createRestaurantEntranceDetails(
    pathX: number,
    front: number,
): Parts {
    const menuX: number = pathX - 0.48;
    const menuZ: number = front - 0.28;
    return [
        box(
            sceneColors.sceneryWoodDark,
            [0.2, 0.27, 0.04],
            [menuX, 0.2, menuZ],
        ),
        box(
            sceneColors.sceneryTrim,
            [0.15, 0.19, 0.045],
            [menuX, 0.21, menuZ - 0.006],
        ),
        ...createLettering(
            'MENU',
            [menuX, 0.23, menuZ - 0.032],
            0.12,
            sceneColors.sceneryWoodDark,
        ),
        ...createLettering(
            'OPEN',
            [pathX, 0.4, front - 0.045],
            0.13,
            sceneColors.policePanelWhite,
        ),
        ...[pathX - 0.65, pathX + 1.5].map((x) =>
            cylinder(
                sceneColors.sceneryBrickBrown,
                0.08,
                0.12,
                [x, 0.12, front - 0.22],
                8,
                'y',
            ),
        ),
        ...[pathX - 0.65, pathX + 1.5].map((x) =>
            box(
                sceneColors.foliageDark,
                [0.14, 0.07, 0.14],
                [x, 0.21, front - 0.22],
            ),
        ),
    ];
}
