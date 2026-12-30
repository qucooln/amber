import { ColorPrimaries, ColorTransfer } from 'src/enum.js';
import { PROFILE_DEFAULTS, detectColorProfile, resolveLut } from 'src/n5/color/color-profile.js';

describe('detectColorProfile', () => {
  it.each([
    ['D-Log', 'dji-dlog'],
    ['D-Log M', 'dji-dlogm'],
    ['D-Log2', 'dji-dlog2'],
    ['HLG', 'hlg'],
    ['Rec.709', 'rec709'],
  ])('reads the DJI color mode %s', (gamma, profile) => {
    expect(detectColorProfile({ DjiCameraColorGammaSxS: gamma, Encoder: 'DJI OsmoPocket4P' })).toEqual({
      profile,
      camera: 'Pocket 4P',
    });
  });

  it('keeps the camera of DJI footage it cannot classify', () => {
    expect(detectColorProfile({ DjiCameraColorGammaSxS: 'Vivid', Encoder: 'DJI OsmoPocket4P' })).toEqual({
      profile: null,
      camera: 'Pocket 4P',
    });
  });

  it('recognizes Apple Log from Blackmagic Camera on iPhone (BT.2020, transfer not signalled)', () => {
    const tags = { Model: 'Apple iPhone 15 Pro Max 13mm' };
    const video = { colorPrimaries: ColorPrimaries.Bt2020, colorTransfer: ColorTransfer.Unknown };

    expect(detectColorProfile(tags, video)).toEqual({ profile: 'apple-log', camera: 'iPhone 15 Pro Max 13mm' });
  });

  it('does not take iPhone HLG video for Apple Log', () => {
    const tags = { Make: 'Apple', Model: 'iPhone 15 Pro Max' };
    const video = { colorPrimaries: ColorPrimaries.Bt2020, colorTransfer: ColorTransfer.AribStdB67 };

    expect(detectColorProfile(tags, video)).toEqual({ profile: null, camera: 'iPhone 15 Pro Max' });
  });

  it('does not guess for other cameras', () => {
    expect(detectColorProfile({ Model: 'ILCE-7M4' }, { colorPrimaries: ColorPrimaries.Bt2020 })).toEqual({
      profile: null,
      camera: 'ILCE-7M4',
    });
    expect(detectColorProfile({})).toEqual({ profile: null, camera: null });
  });

  it('restores DJI log footage by default but leaves Apple Log, HLG and Rec.709 alone', () => {
    expect(PROFILE_DEFAULTS['dji-dlog']).toEqual({ restorable: true, enabled: true });
    expect(PROFILE_DEFAULTS['apple-log']).toEqual({ restorable: true, enabled: false });
    expect(PROFILE_DEFAULTS.hlg.restorable).toBe(false);
    expect(PROFILE_DEFAULTS.rec709.restorable).toBe(false);
  });
});

describe('resolveLut', () => {
  const available = ['v1.cube', 'v2.cube'];
  const space = { restore: null, lut: null, ownerEnabled: true, ownerLut: 'v2.cube' };

  it('follows the space setting', () => {
    expect(resolveLut(space, available)).toBe('v2.cube');
    expect(resolveLut({ ...space, ownerEnabled: false }, available)).toBeNull();
  });

  it('lets a clip choose its own LUT or turn restoring off', () => {
    expect(resolveLut({ ...space, lut: 'v1.cube' }, available)).toBe('v1.cube');
    expect(resolveLut({ ...space, restore: false }, available)).toBeNull();
    expect(resolveLut({ ...space, ownerEnabled: false, restore: true }, available)).toBe('v2.cube');
  });

  it('does not restore when the LUT file is gone or none is set', () => {
    expect(resolveLut({ ...space, ownerLut: 'deleted.cube' }, available)).toBeNull();
    expect(resolveLut({ ...space, ownerLut: null }, available)).toBeNull();
    expect(resolveLut({ restore: null, lut: null, ownerEnabled: null, ownerLut: null }, available)).toBeNull();
  });
});
