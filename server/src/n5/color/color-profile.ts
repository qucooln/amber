import { ColorPrimaries, ColorTransfer } from 'src/enum.js';

// n5: color profiles of footage that may need a LUT to look right (see the footage color design note)
export const COLOR_PROFILES = ['dji-dlog', 'dji-dlogm', 'dji-dlog2', 'hlg', 'rec709', 'apple-log'] as const;
export type ColorProfile = (typeof COLOR_PROFILES)[number];

export const isColorProfile = (value: string): value is ColorProfile =>
  (COLOR_PROFILES as readonly string[]).includes(value);

// restorable: a LUT can bring it back to Rec.709; enabled: restore it unless told otherwise
export const PROFILE_DEFAULTS: Record<ColorProfile, { restorable: boolean; enabled: boolean }> = {
  'dji-dlog': { restorable: true, enabled: true },
  'dji-dlogm': { restorable: true, enabled: true },
  'dji-dlog2': { restorable: true, enabled: true },
  'apple-log': { restorable: true, enabled: false },
  hlg: { restorable: false, enabled: false },
  rec709: { restorable: false, enabled: false },
};

export type ColorTags = { DjiCameraColorGammaSxS?: string; Encoder?: string; Model?: string; Make?: string };
export type ColorVideo = { colorPrimaries?: ColorPrimaries; colorTransfer?: ColorTransfer };

// DJI writes its color mode in a private QuickTime key; the standard color tags of D-Log footage just say bt709
const DJI_GAMMA: Record<string, ColorProfile> = {
  dlog: 'dji-dlog',
  dlogm: 'dji-dlogm',
  dlog2: 'dji-dlog2',
  hlg: 'hlg',
  rec709: 'rec709',
};

const cameraOf = ({ Encoder, Model }: ColorTags) => {
  if (Encoder?.startsWith('DJI')) {
    // "DJI OsmoPocket4P" -> "Pocket 4P"
    return Encoder.replace(/^DJI\s*/, '')
      .replace(/^Osmo\s*/i, '')
      .replaceAll(/([a-z])(\d)/gi, '$1 $2');
  }
  return Model?.replace(/^Apple\s+/, '') || null;
};

const isApple = ({ Make, Model = '' }: ColorTags) => Make === 'Apple' || /^(Apple\s+)?iPhone/i.test(Model);

export const detectColorProfile = (tags: ColorTags, video?: ColorVideo) => {
  const camera = cameraOf(tags);

  if (tags.DjiCameraColorGammaSxS) {
    const key = tags.DjiCameraColorGammaSxS.toLowerCase().replaceAll(/[^\da-z]/g, '');
    return { profile: DJI_GAMMA[key] ?? null, camera };
  }

  // Apple Log is BT.2020 without a standard transfer function (HLG and PQ are signalled)
  const unsignalled =
    video?.colorTransfer === undefined ||
    video.colorTransfer === ColorTransfer.Unknown ||
    video.colorTransfer === ColorTransfer.Reserved;
  if (isApple(tags) && video?.colorPrimaries === ColorPrimaries.Bt2020 && unsignalled) {
    return { profile: 'apple-log' as const, camera };
  }

  return { profile: null, camera };
};

export type LutChoice = {
  restore: boolean | null;
  lut: string | null;
  ownerEnabled: boolean | null;
  ownerLut: string | null;
};

// the LUT a clip uses: its own setting first, then its owner's (a footage space, or the person whose library it is);
// nothing when the file is missing
export const resolveLut = ({ restore, lut, ownerEnabled, ownerLut }: LutChoice, available: string[]) => {
  if (!(restore ?? ownerEnabled ?? false)) {
    return null;
  }
  const name = lut ?? ownerLut;
  return name && available.includes(name) ? name : null;
};
