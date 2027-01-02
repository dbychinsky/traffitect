import type {
    Asset,
    AssetPaint,
    AssetSubcategoryId,
} from '#/assetGallery/registry/assetTypes';
import {
    SERVICE_VEHICLE_KINDS,
    type ServiceVehicleKind,
} from '#/roadService/serviceVehicles';
import { getServiceVehicleModel } from '#/scene/roadService/vehicles/serviceVehicleGeometry';
import {
    VEHICLE_BODY_STYLES,
    type VehicleBodyStyleId,
} from '#/scene/vehicles/models/vehicleBodyStyles';
import { vehiclePaintColors } from '#/shared/theme/colors';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';

/** A new body style has to be named here before the project compiles. */
const BODY_STYLES: Readonly<
    Record<VehicleBodyStyleId, readonly [name: string, AssetSubcategoryId]>
> = {
    ambulance: ['Ambulance', 'vehicles-emergency'],
    bus: ['City bus', 'vehicles-public'],
    'classic-sedan': ['Classic sedan', 'vehicles-passenger'],
    coupe: ['Sports coupe', 'vehicles-passenger'],
    crossover: ['Crossover', 'vehicles-passenger'],
    'fire-engine': ['Fire engine', 'vehicles-emergency'],
    hatchback: ['Hatchback', 'vehicles-passenger'],
    'ladder-truck': ['Ladder truck', 'vehicles-emergency'],
    pickup: ['Pickup', 'vehicles-passenger'],
    'police-sedan': ['Police sedan', 'vehicles-emergency'],
    'police-suv': ['Police SUV', 'vehicles-emergency'],
    sedan: ['Sedan', 'vehicles-passenger'],
    truck: ['Box truck', 'vehicles-commercial'],
    van: ['Minivan', 'vehicles-passenger'],
};

const SERVICE_VEHICLE_NAMES: Readonly<Record<ServiceVehicleKind, string>> = {
    'aerial-platform': 'Aerial platform',
    'dump-truck': 'Dump truck',
    'line-marker': 'Line marker',
    'road-roller': 'Road roller',
    'service-car': 'Service car',
};

/** Names of the paints in the order of the palette. */
export const PAINT_NAMES: readonly string[] = [
    'Cream',
    'Red',
    'Blue',
    'Teal',
    'Yellow',
    'Grey',
    'Silver',
    'Burgundy',
    'Light blue',
    'Green',
    'Graphite',
    'White',
];

const PAINTS: readonly AssetPaint[] = vehiclePaintColors.map(
    (color, index) => ({ color, name: PAINT_NAMES[index] }),
);

const trafficVehicles: readonly Asset[] = Object.values(VEHICLE_TYPES)
    .filter(({ category }) => category !== 'emergency-vehicle')
    .flatMap(({ id: typeId }) =>
        VEHICLE_BODY_STYLES[typeId].map((style, styleIndex) => ({
            style,
            styleIndex,
            typeId,
        })),
    )
    .map(({ style, styleIndex, typeId }, index) => {
        const [name, subcategory] = BODY_STYLES[style.id];

        return {
            // Neighbouring cards show different colours.
            defaultPaintIndex: (index + 1) % vehiclePaintColors.length,
            id: `vehicle-${style.id}`,
            levels: [0, 1, 2],
            model: { kind: 'vehicle', styleIndex, typeId },
            name,
            paints: PAINTS,
            subcategory,
        };
    });

const serviceVehicles: readonly Asset[] = SERVICE_VEHICLE_KINDS.map((kind) => ({
    id: `service-${kind}`,
    levels: [0, 1, 2],
    model: { getModel: () => getServiceVehicleModel(kind), kind: 'lod' },
    name: SERVICE_VEHICLE_NAMES[kind],
    subcategory: 'vehicles-service',
}));

/** Emergency vehicles have a fixed livery instead of paints. */
const emergencyVehicles: readonly Asset[] = Object.values(VEHICLE_TYPES)
    .filter(({ category }) => category === 'emergency-vehicle')
    .flatMap(({ id: typeId }) =>
        VEHICLE_BODY_STYLES[typeId].map(({ id }, styleIndex): Asset => {
            const [name, subcategory] = BODY_STYLES[id];

            return {
                id: `vehicle-${id}`,
                levels: [0, 1, 2],
                model: { kind: 'vehicle', styleIndex, typeId },
                name,
                subcategory,
            };
        }),
    );

export const vehicleAssets: readonly Asset[] = [
    ...trafficVehicles,
    ...emergencyVehicles,
    ...serviceVehicles,
];
