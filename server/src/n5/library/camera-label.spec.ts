import { AssetType } from 'src/enum.js';
import { cameraLabel } from 'src/n5/library/camera-label.js';

const row = (over: Partial<Parameters<typeof cameraLabel>[0]> = {}) => ({
  type: AssetType.Image,
  make: null,
  model: null,
  camera: null,
  djiName: false,
  ...over,
});

describe(cameraLabel.name, () => {
  it('names a camera from its make and model, short for badges and in full for the filter', () => {
    const iphone = row({ make: 'Apple', model: 'iPhone 15 Pro Max' });
    expect(cameraLabel(iphone)).toBe('iPhone 15PM');
    expect(cameraLabel(iphone, { short: false })).toBe('iPhone 15 Pro Max');
    expect(cameraLabel(row({ make: 'SONY', model: 'ILCE-7RM4A' }), { short: false })).toBe('α7R IVA');
  });

  it('gives a clip with the lens in its model the same name as the photos of that phone', () => {
    const clip = row({ type: AssetType.Video, make: 'Apple', model: 'Apple iPhone 15 Pro Max 24mm' });
    expect(cameraLabel(clip, { short: false })).toBe('iPhone 15 Pro Max');
  });

  it('falls back to the camera the color detection read, then to DJI for a Mimo export', () => {
    expect(cameraLabel(row({ type: AssetType.Video, camera: 'DJIMavic 3Pro' }), { short: false })).toBe('Mavic 3Pro');
    expect(cameraLabel(row({ type: AssetType.Video, djiName: true }), { short: false })).toBe('DJI');
    expect(cameraLabel(row())).toBeNull();
  });

  it('names a Mac by its kind, not its model code', () => {
    expect(cameraLabel(row({ model: 'MacBookPro18,1' }), { short: false })).toBe('MacBook Pro');
  });
});
