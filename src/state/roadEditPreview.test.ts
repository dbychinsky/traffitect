import { beforeEach, describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import { findNearestRoadSegment } from '#/roads/network';
import { createStraightRoad } from '#/assetGallery/registry/roadSamples';
import {
    selectRoadEditPreview,
    useRoadEditorStore,
    type RoadEditPreview,
} from '#/state/roadEditorStore';

const ON_ROAD: RoadPoint = { x: 0, z: 0 };

const editor = () => useRoadEditorStore.getState();

function hover(point: RoadPoint = ON_ROAD): RoadEditPreview | null {
    editor().setHoveredRoadSegment(
        findNearestRoadSegment(editor().network, point),
    );
    editor().updateRoadEditPreview();

    return selectRoadEditPreview(editor());
}

function chooseUpgrade(profile: RoadProfile): void {
    editor().selectRoadTool(profile, 'straight');
    editor().selectRoadUpgradeMode(null);
}

describe('hints of the road editing tools', () => {
    beforeEach(() => {
        editor().cancelRoad();
        editor().replaceNetwork(createStraightRoad('two-lane'));
    });

    it('tells which direction button a two-way road needs', () => {
        chooseUpgrade('one-way-two-lane');

        expect(hover()?.rejection).toContain('Select the Two-way road button');
    });

    it('explains why a road with the chosen type stays as it is', () => {
        chooseUpgrade('two-lane');
        const preview = hover();

        expect(preview?.rejection).toBeNull();
        expect(preview?.hint).toContain('already has this type');

        editor().upgradeRoadAtPoint(ON_ROAD);
        expect(editor().roadEditNotice).toBe(preview?.hint);
    });

    it('stays silent where a click would change the road', () => {
        chooseUpgrade('four-lane');
        const preview = hover();

        expect(preview?.rejection).toBeNull();
        expect(preview?.hint).toBeNull();
    });

    it('drops the hint when another road type is chosen', () => {
        chooseUpgrade('two-lane');
        hover();
        editor().selectRoadTool('four-lane', 'straight');

        expect(selectRoadEditPreview(editor())).toBeNull();
    });

    it('gives no hint away from the roads', () => {
        chooseUpgrade('four-lane');

        expect(hover({ x: 0, z: 30 })).toBeNull();
        editor().upgradeRoadAtPoint({ x: 0, z: 30 });
        expect(editor().roadEditNotice).toBeNull();
    });
});
