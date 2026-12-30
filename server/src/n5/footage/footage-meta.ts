import path from 'node:path';
import { ColorTransfer } from 'src/enum.js';

// n5: the color group of a clip, shown on its badge and used by the footage filter
export const FOOTAGE_COLORS = ['dlog', 'dlogm', 'dlog2', 'apple-log', 'hlg', 'hdr10', 'dolby-vision', 'sdr'] as const;
export type FootageColor = (typeof FOOTAGE_COLORS)[number];

const LOG_PROFILES: Record<string, FootageColor> = {
  'dji-dlog': 'dlog',
  'dji-dlogm': 'dlogm',
  'dji-dlog2': 'dlog2',
  'apple-log': 'apple-log',
};

type ColorInput = { profile: string | null; colorTransfer: number | null; dvProfile: number | null };

export const footageColorOf = ({ profile, colorTransfer, dvProfile }: ColorInput): FootageColor => {
  // log footage is told apart by our own detection (its standard color tags say plain bt709)
  if (profile && LOG_PROFILES[profile]) {
    return LOG_PROFILES[profile];
  }
  // Dolby Vision on an HLG / PQ base layer (iPhone HDR is 8.4 on HLG) is grouped with its base layer
  if (colorTransfer === ColorTransfer.AribStdB67 || profile === 'hlg') {
    return 'hlg';
  }
  if (colorTransfer === ColorTransfer.Smpte2084) {
    return 'hdr10';
  }
  if (dvProfile !== null) {
    return 'dolby-vision';
  }
  return 'sdr';
};

// "iPhone 15 Pro Max 24mm" / "iPhone 15 Pro Max 前置" -> "iPhone 15 Pro Max" (the lens is in the detail panel)
export const cameraModelOf = (camera: string | null) => {
  const model = camera?.replace(/\s+(\d+(\.\d+)?mm|前置|后置|front|back)$/i, '').trim();
  return model || null;
};

// the first folder under the footage folder the clip lives in ('' for files right in it)
export const topFolderOf = (originalPath: string, folders: string[]) => {
  for (const folder of folders) {
    const relative = path.relative(folder, originalPath);
    if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
      const parts = relative.split(path.sep);
      return parts.length > 1 ? parts[0] : '';
    }
  }
  return '';
};
