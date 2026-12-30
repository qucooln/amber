import { badgeLabel, badgeSegments, libraryBadges, requestBadge, resetLibraryBadges } from './library-badges.svelte.ts';

const t = (key: string, values: Record<string, string | number> = {}) =>
  ({
    n5_footage_color_dolby_vision: 'Dolby Vision',
    n5_footage_color_hlg: 'HLG',
    n5_footage_color_hdr10: 'HDR10',
    n5_footage_color_dlog: 'D-Log',
    n5_footage_color_apple_log: 'Apple Log',
    n5_badge_slow_motion: `Slow-mo ${values.fps}`,
  })[key] ?? key;

describe('badgeLabel', () => {
  it.each([
    ['a photo', { device: 'α7R IVA' }, 'α7R IVA'],
    ['a RAW photo', { device: 'X-T50', raw: true }, 'X-T50 · RAW'],
    [
      'an HDR video',
      { device: 'iPhone 15PM', video: { width: 2160, height: 3840, fps: 59.94, color: 'dolby-vision' } },
      'iPhone 15PM · 4K60 · Dolby Vision',
    ],
    [
      'a plain video',
      { device: 'iPhone 7', video: { width: 1920, height: 1080, fps: 29.97, color: null } },
      'iPhone 7 · 1080p30',
    ],
    [
      'a slow-motion video',
      { device: 'iPhone 14P', video: { width: 1920, height: 1080, fps: 240, color: null } },
      'iPhone 14P · Slow-mo 240',
    ],
    [
      'a video without its size',
      { device: 'TG-4', video: { width: null, height: null, fps: null, color: null } },
      'TG-4',
    ],
  ] as const)('reads %s', (_, badge, label) => {
    expect(badgeLabel(t as never, badge as never)).toBe(label);
  });
});

describe('badgeSegments', () => {
  it('splits a badge into the camera, the size and frame rate, and chips in the colors of what they say', () => {
    expect(
      badgeSegments(t as never, {
        device: 'Pocket 4P',
        video: { width: 3840, height: 2160, fps: 59.94, color: 'dlog' },
      }),
    ).toEqual({ device: 'Pocket 4P', spec: '4K60', chips: [{ label: 'D-Log', tone: 'log' }] });
    expect(badgeSegments(t as never, { device: 'X-T50', raw: true }).chips).toEqual([{ label: 'RAW', tone: 'raw' }]);
    expect(
      badgeSegments(t as never, {
        device: 'iPhone 15PM',
        video: { width: 3840, height: 2160, fps: 23.98, color: 'apple-log' },
      }).chips,
    ).toEqual([{ label: 'Apple Log', tone: 'apple-log' }]);
    expect(
      badgeSegments(t as never, {
        device: 'iPhone 15PM',
        video: { width: 3840, height: 2160, fps: 59.94, color: 'hlg' },
      }).chips,
    ).toEqual([{ label: 'HLG', tone: 'hdr' }]);
    expect(
      badgeSegments(t as never, {
        device: 'iPhone 14P',
        video: { width: 1920, height: 1080, fps: 240, color: null },
      }),
    ).toEqual({ device: 'iPhone 14P', spec: undefined, chips: [{ label: 'Slow-mo 240', tone: 'slow-motion' }] });
  });
});

describe('requestBadge', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    resetLibraryBadges();
    fetchMock.mockReset().mockImplementation((_: string, init: RequestInit) => {
      const { assetIds } = JSON.parse(init.body as string) as { assetIds: string[] };
      return Promise.resolve(
        Response.json(
          Object.fromEntries(assetIds.filter((id) => id !== 'screenshot').map((id) => [id, { device: `cam-${id}` }])),
        ),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks for the thumbnails on screen together, once', async () => {
    requestBadge('a');
    requestBadge('b');
    requestBadge('screenshot');
    requestBadge('a');

    await vi.waitFor(() => expect(libraryBadges.has('screenshot')).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/n5/assets/badges', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).assetIds).toEqual(['a', 'b', 'screenshot']);
    expect(libraryBadges.get('a')).toEqual({ device: 'cam-a' });
    // nothing to show: remembered, not asked again
    expect(libraryBadges.get('screenshot')).toBeNull();

    requestBadge('a');
    requestBadge('screenshot');
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks in batches the server takes', async () => {
    for (let i = 0; i < 1200; i++) {
      requestBadge(`id-${i}`);
    }

    await vi.waitFor(() => expect(libraryBadges.size).toBe(1200));
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).assetIds.length)).toEqual([500, 500, 200]);
  });
});
