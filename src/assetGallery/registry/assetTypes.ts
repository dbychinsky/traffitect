import type { LaneUseControlSignType } from '#/roads/laneUseControlSigns';
import type { RoadNetwork } from '#/roads/network';
import type { RoadsideTreatment } from '#/roads/roadsideTreatment';
import type { SpeedLimitSignSize } from '#/roads/speedLimitSigns';
import type { TrafficSignType } from '#/roads/trafficSigns';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import type { LodModel } from '#/scene/lod/lodModel';
import type { FlagMount } from '#/scene/scenery/sceneryFlag';
import type { WorkZoneObjectKind } from '#/scene/roadService/workZone/workZoneObjectGeometry';
import type { WideningConcept } from '#/roads/widening/wideningConcepts';
import type { LaneMovementType } from '#/traffic/lanes/laneGraph';
import type { TrafficSignalHeadIndication } from '#/traffic/signals/trafficSignalPlacement';
import type { VehicleTypeId } from '#/traffic/vehicles/vehicleTypes';

/** Describes the regulatory, speed limit, and lane signs of a road. */
export type AssetSign =
    | { readonly type: 'lane-use'; readonly sign: LaneUseAssetSign }
    | { readonly type: 'pedestrian' }
    | {
          readonly type: 'speed-limit';
          readonly size: SpeedLimitSignSize;
          readonly speedLimit: number;
      }
    | { readonly type: TrafficSignType };

/** Contains the parts of a lane-use sign that change its look. */
export interface LaneUseAssetSign {
    readonly lanes: readonly (readonly LaneMovementType[])[];
    readonly type: LaneUseControlSignType;
}

/**
 * Tells which existing game model an asset shows.
 *
 * Every kind has one preview component in `AssetPreview`. Most new models are a
 * `LodModel`, so they only need another registry entry.
 */
export type AssetModel =
    | {
          readonly kind: 'lod';
          readonly getModel: (variant: number) => LodModel;
          readonly getAsphaltModel?: (variant: number) => LodModel | null;
          readonly getScale?: (variant: number) => number;
          readonly flagpole?: readonly [x: number, y: number, z: number];
          readonly flagMount?: FlagMount;
      }
    | { readonly kind: 'road'; readonly createNetwork: () => RoadNetwork }
    | {
          readonly kind: 'roadside';
          readonly createNetwork: () => RoadNetwork;
          readonly treatment: RoadsideTreatment;
      }
    | { readonly kind: 'sign'; readonly sign: AssetSign }
    | {
          readonly kind: 'signal';
          readonly indication: TrafficSignalHeadIndication;
      }
    | {
          readonly kind: 'vehicle';
          readonly styleIndex: number;
          readonly typeId: VehicleTypeId;
      }
    | {
          readonly kind: 'widening';
          /** Null shows the transition of the current road network. */
          readonly createConcept: (() => WideningConcept) | null;
      }
    | { readonly kind: 'work-zone'; readonly object: WorkZoneObjectKind };

/** Limits the first view of a road sample to its interesting part. */
export interface AssetFocus {
    readonly radius: number;
    readonly x: number;
    readonly z: number;
}

/** Describes a colour that the game paints a model with. */
export interface AssetPaint {
    readonly color: string;
    readonly name: string;
}

/** Describes one card of the gallery. */
export interface Asset {
    /** Index of the first shown colour. Only models with paint have one. */
    readonly defaultPaintIndex?: number;
    readonly focus?: AssetFocus;
    readonly id: string;
    /** Detail levels of the game. Empty for a model with one geometry. */
    readonly levels: readonly DetailLevel[];
    readonly model: AssetModel;
    readonly name: string;
    /** Colours that the game paints this model with. */
    readonly paints?: readonly AssetPaint[];
    readonly subcategory: AssetSubcategoryId;
    /** Number of appearances. One by default. */
    readonly variantCount?: number;
    /** Names of the appearances. They are numbered by default. */
    readonly variantNames?: readonly string[];
    /** Direction from the model to the first camera position. */
    readonly viewDirection?: readonly [x: number, y: number, z: number];
}

/** Lists the categories in the order of the navigation. */
export const ASSET_CATEGORIES = [
    {
        id: 'agriculture',
        label: 'Agricultural Equipment',
        subcategories: [{ id: 'agriculture-equipment', label: 'Equipment' }],
    },
    {
        id: 'vehicles',
        label: 'Vehicles',
        subcategories: [
            { id: 'vehicles-passenger', label: 'Passenger' },
            { id: 'vehicles-commercial', label: 'Commercial' },
            { id: 'vehicles-public', label: 'Public transport' },
            { id: 'vehicles-emergency', label: 'Emergency' },
            { id: 'vehicles-service', label: 'Road service' },
        ],
    },
    {
        id: 'buildings',
        label: 'Buildings',
        subcategories: [
            { id: 'buildings-residential', label: 'Residential' },
            { id: 'buildings-commercial', label: 'Commercial' },
            { id: 'buildings-industrial', label: 'Industrial' },
            { id: 'buildings-services', label: 'Services' },
            { id: 'buildings-grounds', label: 'Yards and parking' },
        ],
    },
    {
        id: 'nature',
        label: 'Nature',
        subcategories: [
            { id: 'nature-trees', label: 'Trees' },
            { id: 'nature-bushes', label: 'Bushes' },
            { id: 'nature-vegetation', label: 'Vegetation' },
        ],
    },
    {
        id: 'roads',
        label: 'Roads',
        subcategories: [
            { id: 'roads-urban', label: 'Urban' },
            { id: 'roads-highways', label: 'Highways' },
            { id: 'roads-junctions', label: 'Junctions' },
            { id: 'roads-widening', label: 'Widening prototypes' },
        ],
    },
    {
        id: 'infrastructure',
        label: 'Road infrastructure',
        subcategories: [
            { id: 'infrastructure-sidewalks', label: 'Sidewalks' },
            { id: 'infrastructure-curbs', label: 'Curbs' },
            { id: 'infrastructure-markings', label: 'Markings' },
        ],
    },
    {
        id: 'signs',
        label: 'Traffic signs',
        subcategories: [
            { id: 'signs-priority', label: 'Right of way' },
            { id: 'signs-speed', label: 'Speed limits' },
            { id: 'signs-lanes', label: 'Lane use' },
        ],
    },
    {
        id: 'signals',
        label: 'Traffic lights',
        subcategories: [{ id: 'signals-heads', label: 'Signal heads' }],
    },
    {
        id: 'work-zones',
        label: 'Work zones',
        subcategories: [{ id: 'work-zones-objects', label: 'Equipment' }],
    },
] as const;

export type AssetCategory = (typeof ASSET_CATEGORIES)[number];
export type AssetCategoryId = AssetCategory['id'];
export type AssetSubcategoryId = AssetCategory['subcategories'][number]['id'];
