import { AssetType } from 'src/enum.js';
import { deviceName } from 'src/n5/badges/device-name.js';

// n5: the one name of the camera a photo or clip was taken with, for the thumbnail badge and the filter of the photos
// page alike: from the make and model in its metadata; else the camera the color detection read from the clip's own
// tags ("Pocket 4P", "DJIMavic 3Pro"); else "DJI" for a clip DJI Mimo exported (DJI_20121027_183152_246_video.mp4)
export type CameraSource = {
  type: AssetType | string;
  make: string | null;
  model: string | null;
  camera: string | null;
  // a video named like a DJI camera names its files
  djiName: boolean;
};

export const cameraLabel = (row: CameraSource, { short = true }: { short?: boolean } = {}): string | null => {
  const named = deviceName(row.make, row.model, { short });
  if (named) {
    return named;
  }
  const fromClip = row.camera ? deviceName(null, row.camera.replace(/^DJI\s*/, ''), { short }) : null;
  if (fromClip) {
    return fromClip;
  }
  return row.type === AssetType.Video && row.djiName ? 'DJI' : null;
};

export const isDjiName = (originalFileName: string) => /^DJI_/i.test(originalFileName);
