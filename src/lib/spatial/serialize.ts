import type {
  SerializedImmersiveSpace,
  SerializedSpatialPin,
} from '@/components/spatial/Viewer3DCanvas';
import type {
  ImmersiveSpaceDetailView,
  ImmersiveSpaceView,
  SpatialPinView,
} from '@/db/repositories/spatial';

export interface SerializedImmersiveSpaceDetail {
  space: SerializedImmersiveSpace;
  pins: SerializedSpatialPin[];
}

export function serializeImmersiveSpace(
  space: ImmersiveSpaceView
): SerializedImmersiveSpace {
  return {
    id: space.id,
    establishmentId: space.establishmentId,
    tourId: space.tourId,
    slug: space.slug,
    title: space.title,
    description: space.description,
    level: space.level,
    fileFormat: space.fileFormat,
    hasPrimaryAsset: space.hasPrimaryAsset,
    hasMobileAsset: space.hasMobileAsset,
    fileSizeBytes: space.fileSizeBytes,
    mobileFileSizeBytes: space.mobileFileSizeBytes,
    primaryAssetUrl: space.primaryAssetUrl,
    mobileAssetUrl: space.mobileAssetUrl,
    defaultCameraJson: space.defaultCameraJson,
    floorplanConfigJson: space.floorplanConfigJson,
    isPublished: space.isPublished,
    sortOrder: space.sortOrder,
    pinsCount: space.pinsCount,
  };
}

export function serializeSpatialPin(pin: SpatialPinView): SerializedSpatialPin {
  return {
    id: pin.id,
    establishmentId: pin.establishmentId,
    spaceId: pin.spaceId,
    resourceId: pin.resourceId,
    menuItemId: pin.menuItemId,
    kind: pin.kind,
    label: pin.label,
    description: pin.description,
    posX: pin.posX,
    posY: pin.posY,
    posZ: pin.posZ,
    color: pin.color,
    metadataJson: pin.metadataJson,
    sortOrder: pin.sortOrder,
    resource: pin.resource,
    menuItem: pin.menuItem,
  };
}

export function serializeImmersiveSpaceDetail(
  detail: ImmersiveSpaceDetailView
): SerializedImmersiveSpaceDetail {
  return {
    space: serializeImmersiveSpace(detail.space),
    pins: detail.pins.map(serializeSpatialPin),
  };
}

