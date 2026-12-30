import LibraryColorSetting from '#lib/n5/library/LibraryColorSetting.svelte';
import { screen } from '#test/unit/n5/dom.ts';
import { toastManager } from '@immich/ui';
import type { Mock } from 'vitest';
import { render } from 'vitest-browser-svelte';

const V1 = 'DJI OSMO Pocket 4P D-Log to Rec.709 V1.0 size33.cube';
const V2 = 'DJI OSMO Pocket 4P D-Log to Rec.709 V2.0 size33.cube';
const dlog = {
  profile: 'dji-dlog',
  restorable: true,
  count: 12,
  cameras: ['Pocket 4P'],
  enabled: true,
  lut: V2,
  luts: [V1, V2],
};
const rec709 = { profile: 'rec709', restorable: false, count: 3, cameras: [], enabled: false, lut: null, luts: [] };

describe('LibraryColorSetting', () => {
  let fetchMock: Mock<(url: string, init?: RequestInit) => Promise<Response>>;

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the log modes of your videos and changes them', async () => {
    fetchMock = vi.fn((_url: string, init?: RequestInit) =>
      Promise.resolve(Response.json(init?.method === 'PUT' ? { regenerated: 12 } : { profiles: [dlog, rec709] })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const success = vi.spyOn(toastManager, 'success');
    await render(LibraryColorSetting, {});

    await expect.poll(() => document.querySelector('[data-n5-library-color]')?.textContent).toContain('D-Log');
    expect(document.querySelector('[data-n5-library-color]')!.textContent).not.toContain('Rec.709');

    screen.getByRole('switch', { name: 'Restore D-Log' }).click();

    await expect.poll(() => fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')).toBeDefined();
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')!;
    expect(put[0]).toBe('/api/n5/library/color');
    expect(JSON.parse(put[1]!.body as string)).toEqual({ profile: 'dji-dlog', enabled: false, lut: V2 });
    await expect.poll(() => success.mock.calls.length).toBe(1);
  });

  it('shows nothing while the library has no log videos', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ profiles: [rec709] }))),
    );
    await render(LibraryColorSetting, {});

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.querySelector('[data-n5-library-color]')).toBeNull();
  });
});
