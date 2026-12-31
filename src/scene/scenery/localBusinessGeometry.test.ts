import { describe, expect, it } from 'vitest';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { getSceneryModel } from '#/scene/scenery/sceneryGeometry';
import {
    BUSINESS_SITES,
    GROCERY_DOCK_X,
    GROCERY_GARDEN,
    GROCERY_ISLANDS,
    GROCERY_REAR_DOOR_X,
    GROCERY_WASTE_YARD,
    LOCAL_BUSINESS_KINDS,
} from '#/scenery/localBusinessLayout';

describe('models of small businesses', () => {
    it('closes only the Family Diner parking aisle at the rear', () => {
        const material = new MeshBasicMaterial({ side: DoubleSide });
        const heightAtRear = (variant: number): number => {
            const geometry = getSceneryModel('family-restaurant', variant)
                .levels[0];
            const mesh = new Mesh(geometry, material);
            return (
                new Raycaster(
                    new Vector3(-1.875, 2, 2.34),
                    new Vector3(0, -1, 0),
                ).intersectObject(mesh)[0]?.point.y ?? 0
            );
        };
        expect(heightAtRear(0)).toBeGreaterThan(0.05);
        expect(heightAtRear(1)).toBeLessThan(0.05);
        material.dispose();
    });

    it('keeps the detailed diner within a bounded geometry budget', () => {
        const model = getSceneryModel('family-restaurant', 0);
        const count = (model.levels[0].index?.count ?? 0) / 3;
        expect(count).toBeLessThan(12000);
        expect((model.levels[1].index?.count ?? 0) / 3).toBeLessThan(
            count * 0.6,
        );
    });

    it('keeps the diner service yard compact and joins its edge lawns', () => {
        const material = new MeshBasicMaterial({ side: DoubleSide });
        const mesh = new Mesh(
            getSceneryModel('family-restaurant', 0).levels[0],
            material,
        );
        const heightAt = (x: number, z: number): number =>
            new Raycaster(
                new Vector3(x, 2, z),
                new Vector3(0, -1, 0),
            ).intersectObject(mesh)[0]?.point.y ?? 0;

        expect(heightAt(-0.6, 1.5)).toBeLessThan(0.05);
        expect(heightAt(-0.6, 2.45)).toBeGreaterThan(0.05);
        expect(heightAt(-1.6, 2.45)).toBeGreaterThan(0.05);
        expect(heightAt(0.9, 1.5)).toBeLessThan(0.05);
        expect(heightAt(1.5, 1.5)).toBeGreaterThan(0.08);
        expect(heightAt(-0.1, -2.2)).toBeGreaterThan(0.08);
        expect(heightAt(3.1, 2.18)).toBeGreaterThan(0.08);
        material.dispose();
    });

    it('adds a second table row to the Family Diner porch only', () => {
        const material = new MeshBasicMaterial({ side: DoubleSide });
        const tableHeight = (variant: number): number => {
            const mesh = new Mesh(
                getSceneryModel('family-restaurant', variant).levels[0],
                material,
            );
            return (
                new Raycaster(
                    new Vector3(1.55, 0.5, -1.58),
                    new Vector3(0, -1, 0),
                ).intersectObject(mesh)[0]?.point.y ?? 0
            );
        };

        expect(tableHeight(0)).toBeGreaterThan(0.15);
        expect(tableHeight(1)).toBeLessThan(0.15);
        material.dispose();
    });

    it.each([0, 1])(
        'plants the edges of grocery parking and provides carts and a loading dock in variant %s',
        (variant) => {
            const material = new MeshBasicMaterial({ side: DoubleSide });
            const geometry = getSceneryModel('grocery-store', variant)
                .levels[0];
            const mesh = new Mesh(geometry, material);
            const heightAt = (x: number, z: number): number =>
                new Raycaster(
                    new Vector3(x, 2, z),
                    new Vector3(0, -1, 0),
                ).intersectObject(mesh)[0]?.point.y ?? 0;
            const { depth, centerZ = 0 } = BUSINESS_SITES['grocery-store'];
            // Curbed lawns: behind the parking and beside the side way.
            expect(heightAt(2.125, centerZ + depth / 2 - 0.1)).toBeGreaterThan(
                0.05,
            );
            expect(heightAt(3.5, 0)).toBeGreaterThan(0.05);
            for (const { back, front, left, right } of GROCERY_ISLANDS) {
                expect(
                    heightAt((left + right) / 2, front + 0.05),
                ).toBeGreaterThan(0.05);
                expect(back).toBeGreaterThan(front);
            }
            // The side way, a parking space, and the loading zone stay flat.
            expect(heightAt(2.325, 1)).toBeLessThan(0.05);
            expect(heightAt(-1.3, 3.2)).toBeLessThan(0.05);
            // Containers stand at the dead end of the rear aisle.
            const { back, front, left, right } = GROCERY_WASTE_YARD;
            expect(
                heightAt((left + right) / 2, (front + back) / 2 - 0.3),
            ).toBeGreaterThan(0.2);
            expect(heightAt(GROCERY_DOCK_X, 2.3)).toBeLessThan(0.05);
            expect(heightAt(0.5, 0.11)).toBeGreaterThan(0.5);
            // The dock is at the left end and the customer entrance at the right.
            expect(heightAt(GROCERY_DOCK_X, 1.5)).toBeGreaterThan(0.6);
            expect(heightAt(GROCERY_REAR_DOOR_X, 1.3)).toBeGreaterThan(0.5);
            // No curb divides the lawn behind the outer row.
            const [, rowEnd, behind] = GROCERY_GARDEN;
            expect(heightAt(1.5, rowEnd.back)).toBeGreaterThan(0.08);
            expect(rowEnd.back).toBe(behind.front);
            material.dispose();
        },
    );

    it('extends Farm Supply behind its front parking and display yard', () => {
        const farm = getSceneryModel('hardware-store', 1).levels[0];
        const hardwareStore = getSceneryModel('hardware-store', 0).levels[0];
        farm.computeBoundingBox();
        hardwareStore.computeBoundingBox();

        expect(farm.boundingBox?.min.z).toBeLessThan(-2.7);
        expect(farm.boundingBox?.max.z).toBeGreaterThan(6);
        expect(farm.boundingBox?.min.x).toBeLessThan(-3);
        expect(farm.boundingBox?.max.x).toBeGreaterThan(4);
        expect(hardwareStore.boundingBox?.max.z).toBeLessThan(3);
    });

    it.each(LOCAL_BUSINESS_KINDS)(
        'keeps a %s as low as one storey with its roof',
        (kind) => {
            const [first, second] = [0, 1].map((variant) => {
                const geometry = getSceneryModel(kind, variant).levels[0];
                geometry.computeBoundingBox();

                return geometry.boundingBox;
            });

            // The two-storey shopping center is 1.6 units high.
            expect(first?.max.y).toBeLessThan(1.5);
            // Both appearances share one shadow, so their shapes are equal.
            expect(second?.max.y).toBeCloseTo(first?.max.y ?? 0);
        },
    );
});
