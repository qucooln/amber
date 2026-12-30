import type { FootageItem } from '../footage/footage-filter.ts';
import { clipsIn, crumbs, findFolder, folderStats, summarize, type FolderTree } from './organize-tree.ts';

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

const item = (id: string, dir: string, size: number, takenAt = '2015-10-17T10:00:00.000Z'): FootageItem => ({
  id,
  width: 3840,
  height: 2160,
  fps: 59.94,
  color: 'dlog',
  camera: 'Pocket 4P',
  durationMs: 1000,
  rating: null,
  takenAt,
  folder: '',
  dir,
  size,
  collectionIds: [],
});

describe('crumbs', () => {
  it('walks from the footage folder down to the current folder', () => {
    expect(crumbs(tree, '/footage/video/青岚/pocket')).toEqual([
      { name: 'video', path: '/footage/video' },
      { name: '青岚', path: '/footage/video/青岚' },
      { name: 'pocket', path: '/footage/video/青岚/pocket' },
    ]);
  });

  it('is just the footage folder at its top', () => {
    expect(crumbs(tree, '/footage/video')).toEqual([{ name: 'video', path: '/footage/video' }]);
  });
});

describe('findFolder', () => {
  it('finds a folder, or the footage folder itself', () => {
    expect(findFolder(tree, '/footage/video/青岚')?.children.map(({ name }) => name)).toEqual(['pocket']);
    expect(findFolder(tree, '/footage/video')?.name).toBe('video');
    expect(findFolder(tree, '/footage/video/没有')).toBeUndefined();
  });
});

describe('folder contents', () => {
  const items = [
    item('a', '/footage/video/青岚', 100, '2015-10-14T10:00:00.000Z'),
    item('b', '/footage/video/青岚', 200, '2015-10-16T10:00:00.000Z'),
    item('c', '/footage/video/青岚/pocket', 300),
    item('d', '/footage/video/青岚2', 400),
  ];

  it('counts everything under a folder, its subfolders included', () => {
    expect(folderStats(items, '/footage/video/青岚')).toEqual({ count: 3, size: 600 });
    expect(folderStats(items, '/footage/video')).toEqual({ count: 4, size: 1000 });
  });

  it('lists the clips right in a folder, newest first', () => {
    expect(clipsIn(items, '/footage/video/青岚').map(({ id }) => id)).toEqual(['b', 'a']);
  });
});

describe('summarize', () => {
  it('counts what moved and lists what did not, with the reason', () => {
    expect(
      summarize([
        { kind: 'file', id: 'a', path: '/footage/video/青岚/a.MP4', to: '/footage/video/精选/a.MP4', ok: true },
        {
          kind: 'file',
          id: 'b',
          path: '/footage/video/青岚/b.MP4',
          to: '/footage/video/精选/b.MP4',
          ok: false,
          error: 'exists',
        },
        {
          kind: 'folder',
          path: '/footage/video/青岚/pocket',
          to: '/footage/video/精选/pocket',
          ok: false,
          error: 'exists',
        },
      ]),
    ).toEqual({
      done: 1,
      failed: [
        { name: 'b.MP4', error: 'exists' },
        { name: 'pocket', error: 'exists' },
      ],
    });
  });
});
