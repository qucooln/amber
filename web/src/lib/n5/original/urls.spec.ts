import { factory } from '#test/unit/factories.ts';
import { AssetTypeEnum, type SharedLinkResponseDto } from '@immich/sdk';
import { atHomeOriginal, localOriginalUrl, parseLocalOriginalUrl } from './urls.ts';

const home = vi.hoisted(() => ({ on: true }));
vi.mock('./at-home.svelte.ts', () => ({ originals: home }));

const photo = (originalMimeType: string) =>
  factory.asset({ id: 'a1', type: AssetTypeEnum.Image, originalMimeType, thumbhash: 'th' });

describe('atHomeOriginal', () => {
  beforeEach(() => {
    home.on = true;
  });

  it('is a HEIC’s or a DNG’s own address', () => {
    expect(atHomeOriginal(photo('image/heic'), undefined, '/original', false)).toBe('n5-original:heic:a1:th');
    expect(atHomeOriginal(photo('image/x-adobe-dng'), undefined, '/original', false)).toBe('n5-original:dng:a1:th');
  });

  it('is the original itself when the browser shows it', () => {
    expect(atHomeOriginal(photo('image/jpeg'), undefined, '/original', true)).toBe('/original');
  });

  it('is nowhere for what the browser cannot show and has no way round (a TIFF)', () => {
    expect(atHomeOriginal(photo('image/tiff'), undefined, '/original', false)).toBeUndefined();
  });

  it('is nowhere away from home, or on a shared link', () => {
    home.on = false;
    expect(atHomeOriginal(photo('image/heic'), undefined, '/original', false)).toBeUndefined();
    home.on = true;
    expect(atHomeOriginal(photo('image/heic'), {} as SharedLinkResponseDto, '/original', false)).toBeUndefined();
  });
});

describe('local original addresses', () => {
  it('reads back what it makes', () => {
    expect(parseLocalOriginalUrl(localOriginalUrl(photo('image/heif')))).toEqual({
      kind: 'heic',
      id: 'a1',
      cacheKey: 'th',
    });
    expect(parseLocalOriginalUrl('/api/assets/a1/original')).toBeUndefined();
    expect(localOriginalUrl(factory.asset({ type: AssetTypeEnum.Video, originalMimeType: 'image/heic' }))).toBe(
      undefined,
    );
  });
});
