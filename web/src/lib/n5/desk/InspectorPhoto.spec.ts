import { factory } from '#test/unit/factories.ts';
import { render } from 'vitest-browser-svelte';
import '../../../app.css';
import InspectorPhoto from './InspectorPhoto.svelte';

const info = {
  years: [2024, 2026],
  kinds: ['screenshot'],
  albums: [{ id: 'al2', name: 'Traveling / 2015.07雾松岭' }],
  copies: { disk: 1, sha1: null, check: 'ok', backups: [], source: 'icloud' },
};

describe('InspectorPhoto', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => Promise.resolve(Response.json(url.includes('/info') ? info : {}))),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const find = (name: string) => document.querySelector<HTMLElement>(`[data-n5-ins-${CSS.escape(name)}]`);

  it('says what kind of picture it is, where it is on the rings, the albums it is in and its copies', async () => {
    const asset = factory.asset({
      originalFileName: 'IMG_9111.PNG',
      localDateTime: '2026-08-23T14:36:00.000Z',
      exifInfo: { make: null, model: null, exifImageWidth: 1290, exifImageHeight: 2796, fileSizeInByte: 204_817 },
    });
    await render(InspectorPhoto, { asset });

    await vi.waitFor(() => expect(find('kinds')?.textContent).toContain('Screenshot'));
    expect(find('ring')?.querySelector('svg')).not.toBeNull();
    expect(find('albums')?.querySelector('a')?.getAttribute('href')).toBe('/albums/al2');
    expect(find('copies')?.textContent?.trim()).not.toBe('');
    expect(find('marks')).not.toBeNull();

    const locate = vi.fn();
    addEventListener('n5-locate-ring', locate, { once: true });
    find('locate')?.click();
    expect(locate).toHaveBeenCalledWith(expect.objectContaining({ detail: { id: asset.id, year: 2026, asset } }));
  });

  it('shows the four exposure numbers of a camera photo', async () => {
    const asset = factory.asset({
      originalFileName: 'DSCF0001.JPG',
      exifInfo: { make: 'FUJIFILM', model: 'X-T50', iso: 200, fNumber: 2.8, exposureTime: '1/250', focalLength: 35 },
    });
    await render(InspectorPhoto, { asset });

    const chips = [...document.querySelectorAll('[data-n5-ins-exposure] span')].map((chip) => chip.textContent);
    expect(chips).toEqual(['ISO 200', 'ƒ/2.8', '1/250 s', '35 mm']);
  });
});
