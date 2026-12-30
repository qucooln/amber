import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
import { factory } from '#test/unit/factories.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { useNavigation } from '#test/unit/n5/navigation.ts';
import { AssetTypeEnum } from '@immich/sdk';
import { toastManager } from '@immich/ui';
import { tick } from 'svelte';
import type { Mock } from 'vitest';
import type { FootageItem } from '../footage/footage-filter.ts';
import FootageFolders from './FootageFolders.svelte';
import type { FolderTree } from './organize-tree.ts';

useNavigation('/footage/folders?path=%2Ffootage%2Fvideo%2F%E9%9D%92%E5%B2%9A');

const INTERNAL = 'internal-user';
const space = { id: 'space-1', name: '素材', ownerUserId: INTERNAL, folders: [] };
const tree: FolderTree = {
  roots: [
    {
      label: 'video',
      path: '/footage/video',
      children: [
        {
          name: '青岚',
          path: '/footage/video/青岚',
          children: [{ name: 'pocket', path: '/footage/video/青岚/pocket', children: [] }],
        },
        { name: '精选', path: '/footage/video/精选', children: [] },
      ],
    },
  ],
};
const item = (id: string, dir: string): FootageItem => ({
  id,
  width: 3840,
  height: 2160,
  fps: 59.94,
  color: 'dlog',
  camera: 'Pocket 4P',
  durationMs: 1000,
  rating: null,
  takenAt: '2015-10-17T10:00:00.000Z',
  folder: '青岚',
  dir,
  size: 1024 ** 3,
  collectionIds: [],
});
const items = [
  item('a', '/footage/video/青岚'),
  item('b', '/footage/video/青岚/pocket'),
  item('c', '/footage/video/青岚/pocket'),
];
const clips = Object.fromEntries(
  items.map(({ id }) => [
    id,
    factory.asset({
      id,
      ownerId: INTERNAL,
      type: AssetTypeEnum.Video,
      isFavorite: false,
      originalFileName: `${id}.MP4`,
    }),
  ]),
);

describe('FootageFolders', () => {
  let fetchMock: Mock<(url: string, init?: RequestInit) => Promise<Response>>;
  const bodyOf = (url: string) => {
    const call = fetchMock.mock.calls.findLast(([called, init]) => called === url && init?.method === 'POST');
    return call ? (JSON.parse(call[1]!.body as string) as unknown) : undefined;
  };

  beforeEach(() => {
    // the gallery lays out what the document has scrolled to; a menu focused in an earlier test can leave it scrolled
    document.scrollingElement?.scrollTo(0, 0);
    fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/n5/spaces/space-1/folders' && init?.method === 'GET') {
        return Promise.resolve(Response.json(tree));
      }
      if (url === '/api/n5/spaces/space-1/footage') {
        return Promise.resolve(Response.json(items));
      }
      if (url === '/api/n5/footage/assets') {
        const { assetIds } = JSON.parse(init!.body as string) as { assetIds: string[] };
        return Promise.resolve(Response.json(assetIds.map((id) => clips[id])));
      }
      if (url === '/api/n5/spaces/space-1/organize/move') {
        return Promise.resolve(
          Response.json({
            results: [
              { kind: 'file', id: 'a', path: '/footage/video/青岚/a.MP4', to: '/footage/video/精选/a.MP4', ok: true },
            ],
          }),
        );
      }
      if (url === '/api/n5/spaces/space-1/organize/delete') {
        return Promise.resolve(
          Response.json({ results: [{ kind: 'file', id: 'a', path: '/footage/video/青岚/a.MP4', to: '', ok: true }] }),
        );
      }
      if (url === '/api/n5/spaces/space-1/organize/rename' || url === '/api/n5/spaces/space-1/folders') {
        return Promise.resolve(Response.json({ kind: 'folder', path: '', to: '/footage/video/青岚&白屿', ok: true }));
      }
      return Promise.resolve(Response.json([]));
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    assetMultiSelectManager.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const show = async () => {
    await renderWithTooltips(FootageFolders, { spaces: [space] });
    await expect.poll(() => document.querySelectorAll('[data-n5-footage-badge]').length).toBe(1);
  };

  it('shows where you are, the subfolders with what is in them, and the clips right here', async () => {
    await show();

    expect(document.querySelector('[data-n5-crumbs]')?.textContent?.replaceAll(/\s+/g, '')).toBe('video青岚');
    const subfolders = document.querySelector('[data-n5-subfolders]')!;
    expect(subfolders.textContent).toContain('pocket');
    expect(subfolders.textContent).toContain('2 clips · 2 GiB');
    // the tree is open down to the current folder
    expect(document.querySelector('[data-n5-folder="/footage/video/青岚/pocket"]')).toBeTruthy();
    expect(document.querySelector('[data-n5-folder="/footage/video/青岚"]')?.getAttribute('aria-current')).toBe('true');
  });

  it('moves the selected clips to the folder you pick, and says how it went', async () => {
    const success = vi.spyOn(toastManager, 'success');
    await show();
    assetMultiSelectManager.selectAssets([factory.timelineAsset({ id: 'a' })]);
    await tick();

    await fireEvent.click(screen.getByRole('button', { name: 'Move to folder…' }));
    await expect.poll(() => document.querySelectorAll('[role="dialog"] [data-n5-folder]').length).toBeGreaterThan(0);
    // it opens at the folder the clip is in, so the folders next to it are right there
    expect(document.querySelector('[role="dialog"] [data-n5-folder="/footage/video/青岚/pocket"]')).toBeTruthy();
    await fireEvent.click(document.querySelector('[role="dialog"] [data-n5-folder="/footage/video/精选"]')!);
    // choosing does not fold the tree up again
    expect(document.querySelector('[role="dialog"] [data-n5-folder="/footage/video/青岚/pocket"]')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Move here' }));

    await expect
      .poll(() => bodyOf('/api/n5/spaces/space-1/organize/move'))
      .toEqual({
        assetIds: ['a'],
        folders: [],
        target: '/footage/video/精选',
      });
    await expect.poll(() => success.mock.calls.at(-1)?.[0]).toBe('Moved 1');
  });

  it('renames a subfolder from its menu', async () => {
    await show();

    const card = [...document.querySelectorAll('[data-n5-subfolders] > div')].find((element) =>
      element.textContent?.includes('pocket'),
    )!;
    await fireEvent.click(card.querySelector('button[title="Folder options"], button[aria-label="Folder options"]')!);
    const renameOption = [...document.querySelectorAll('[role="menuitem"]')].findLast(
      (option) => option.textContent?.trim() === 'Rename',
    )!;
    await fireEvent.click(renameOption);
    await expect.poll(() => document.querySelector('[role="dialog"] input')).toBeTruthy();
    await fireEvent.input(document.querySelector('[role="dialog"] input')!, { target: { value: 'pocket 4p' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Rename' }));

    await expect
      .poll(() => bodyOf('/api/n5/spaces/space-1/organize/rename'))
      .toEqual({
        folder: '/footage/video/青岚/pocket',
        name: 'pocket 4p',
      });
  });

  it('makes a new folder in the current one', async () => {
    await show();

    await fireEvent.click(screen.getByRole('button', { name: 'New folder' }));
    await expect.poll(() => document.querySelector('[role="dialog"] input')).toBeTruthy();
    await fireEvent.input(document.querySelector('[role="dialog"] input')!, { target: { value: 'day2' } });
    const buttons = screen.getAllByRole('button', { name: 'New folder' });
    await fireEvent.click(buttons.at(-1)!);

    await expect
      .poll(() => bodyOf('/api/n5/spaces/space-1/folders'))
      .toEqual({ parent: '/footage/video/青岚', name: 'day2' });
  });

  const confirmInDialog = async () => {
    await expect.poll(() => document.querySelector('[role="dialog"]')).toBeTruthy();
    const confirm = [...document.querySelectorAll('[role="dialog"] button')].find(
      (button) => button.textContent?.trim() === 'Delete',
    )!;
    await fireEvent.click(confirm);
  };

  it('deletes the selected clips after asking', async () => {
    const success = vi.spyOn(toastManager, 'success');
    await show();
    assetMultiSelectManager.selectAssets([factory.timelineAsset({ id: 'a' })]);
    await tick();

    await fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await expect.poll(() => document.querySelector('[role="dialog"]')?.textContent).toContain('Delete 1 clip(s)?');
    await confirmInDialog();

    await expect.poll(() => bodyOf('/api/n5/spaces/space-1/organize/delete')).toEqual({ assetIds: ['a'] });
    await expect.poll(() => success.mock.calls.at(-1)?.[0]).toBe('Deleted 1; you can get them back for 30 days');
  });

  it('deletes a subfolder from its menu, saying what is in it', async () => {
    await show();

    const card = [...document.querySelectorAll('[data-n5-subfolders] > div')].find((element) =>
      element.textContent?.includes('pocket'),
    )!;
    await fireEvent.click(card.querySelector('button[title="Folder options"], button[aria-label="Folder options"]')!);
    const option = [...document.querySelectorAll('[role="menuitem"]')].findLast(
      (element) => element.textContent?.trim() === 'Delete folder',
    )!;
    await fireEvent.click(option);
    await expect
      .poll(() => document.querySelector('[role="dialog"]')?.textContent)
      .toContain('Delete "pocket" and the 2 clip(s) in it (2 GiB)?');
    await confirmInDialog();

    await expect
      .poll(() => bodyOf('/api/n5/spaces/space-1/organize/delete'))
      .toEqual({
        folders: ['/footage/video/青岚/pocket'],
      });
  });

  it('uploads the picked files into the folder you are in', async () => {
    const sent: { url: string; body: unknown }[] = [];
    class FakeXhr extends EventTarget {
      url = '';
      upload = new EventTarget();
      open(_method: string, url: string) {
        this.url = url;
      }
      setRequestHeader() {}
      send(body: unknown) {
        sent.push({ url: this.url, body });
      }
      abort() {}
    }
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    await show();

    const input = document.querySelector<HTMLInputElement>('[data-n5-upload-input]')!;
    const files = new DataTransfer();
    files.items.add(new File(['clip'], 'DJI_0009.MP4', { type: 'video/mp4' }));
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));

    await expect.poll(() => sent.length).toBe(1);
    const url = new URL(sent[0].url, 'http://localhost');
    expect(url.searchParams.get('folder')).toBe('/footage/video/青岚');
    expect(url.searchParams.get('name')).toBe('DJI_0009.MP4');
    expect(document.querySelector('[data-n5-uploads]')?.textContent).toContain('DJI_0009.MP4');
  });
});
