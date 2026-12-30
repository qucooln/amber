import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { toastManager } from '@immich/ui';
import { locale } from 'svelte-i18n';
import type { Mock } from 'vitest';
import { render } from 'vitest-browser-svelte';
import FootageRecycle from './FootageRecycle.svelte';
import { daysLeft, placeOf, type RecycleItem } from './recycle-data.ts';

const space = {
  id: 'space-1',
  name: '素材',
  ownerUserId: 'internal',
  folders: [{ id: 'f1', path: '/footage/video', label: 'video' }],
};
const items: RecycleItem[] = [
  {
    id: 'del-1',
    kind: 'file',
    name: 'DJI_0001.MP4',
    originalPath: '/footage/video/青岚/day1/DJI_0001.MP4',
    deletedAt: '2015-11-19T10:00:00.000Z',
    purgeAt: '2099-12-19',
    assetId: 'clip',
    count: 1,
    size: 1024 ** 3,
  },
  {
    id: 'del-2',
    kind: 'folder',
    name: '精选',
    originalPath: '/footage/video/精选',
    deletedAt: '2015-11-19T09:00:00.000Z',
    purgeAt: '2099-12-19',
    assetId: 'other',
    count: 3,
    size: 3 * 1024 ** 3,
  },
];

describe('recycle helpers', () => {
  it('counts the days until it is emptied', () => {
    expect(daysLeft('2015-12-19', new Date(2015, 10, 19, 15))).toBe(30);
    expect(daysLeft('2015-11-19', new Date(2015, 10, 19, 15))).toBe(0);
    expect(daysLeft('2015-11-01', new Date(2015, 10, 19, 15))).toBe(0);
  });

  it('says where it was from the footage folder on', () => {
    expect(placeOf('/footage/video/青岚/day1/a.MP4', space.folders)).toBe('video/青岚/day1');
    expect(placeOf('/footage/video/精选', space.folders)).toBe('video');
  });
});

describe('FootageRecycle', () => {
  let fetchMock: Mock<(url: string, init?: RequestInit) => Promise<Response>>;
  const bodyOf = (url: string) => {
    const call = fetchMock.mock.calls.findLast(([called]) => called === url);
    return call ? (JSON.parse(call[1]!.body as string) as unknown) : undefined;
  };

  beforeEach(() => {
    fetchMock = vi.fn((url: string) => {
      if (url === '/api/n5/spaces/space-1/recycle') {
        return Promise.resolve(Response.json(items));
      }
      return Promise.resolve(
        Response.json({ results: [{ kind: 'file', path: '/x/DJI_0001.MP4', to: '/y/DJI_0001.MP4', ok: true }] }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const show = async () => {
    await render(FootageRecycle, { spaces: [space] });
    await expect.poll(() => document.querySelectorAll('[data-n5-recycle-item]').length).toBe(2);
  };

  it('lists what was deleted, where it was and how long it stays', async () => {
    await show();

    const file = document.querySelector('[data-n5-recycle-item="del-1"]')!.textContent!;
    expect(file).toContain('DJI_0001.MP4');
    expect(file).toContain('video/青岚/day1');
    expect(file).toContain('1 GiB');
    expect(file).toMatch(/Gone for good in \d+ days/);
    expect(document.querySelector('[data-n5-recycle-item="del-2"]')!.textContent).toContain('Folder · 3 clips · 3 GiB');
  });

  it('writes the day headings in the language of the site, not of the browser', async () => {
    await locale.set('zh-Hans');
    try {
      await show();

      const day = new Date(items[0].deletedAt).toLocaleDateString('zh-Hans', {
        month: 'long',
        day: 'numeric',
        weekday: 'short',
      });
      expect(document.body.textContent).toContain(day);
    } finally {
      await locale.set('dev');
    }
  });

  it('restores one item', async () => {
    const success = vi.spyOn(toastManager, 'success');
    await show();

    const row = document.querySelector('[data-n5-recycle-item="del-1"]')!;
    await fireEvent.click(
      [...row.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Restore')!,
    );

    await expect.poll(() => bodyOf('/api/n5/spaces/space-1/recycle/restore')).toEqual({ ids: ['del-1'] });
    await expect.poll(() => success.mock.calls.at(-1)?.[0]).toBe('Restored 1');
  });

  it('deletes the chosen items for good after asking', async () => {
    await show();

    for (const box of document.querySelectorAll<HTMLInputElement>('[data-n5-recycle-item] input[type="checkbox"]')) {
      await fireEvent.click(box);
    }
    expect(screen.getByText('2 selected')).toBeInTheDocument();
    const bar = document.querySelector('[data-n5-recycle]')!.firstElementChild!;
    await fireEvent.click(
      [...bar.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Delete for good')!,
    );
    await expect
      .poll(() => document.querySelector('[role="dialog"]')?.textContent)
      .toContain('Delete these 2 for good? This cannot be undone.');
    const confirm = [...document.querySelectorAll('[role="dialog"] button')].find(
      (button) => button.textContent?.trim() === 'Delete for good',
    )!;
    await fireEvent.click(confirm);

    await expect.poll(() => bodyOf('/api/n5/spaces/space-1/recycle/purge')).toEqual({ ids: ['del-1', 'del-2'] });
  });
});
