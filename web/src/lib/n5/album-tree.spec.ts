import { factory } from '#test/unit/factories.ts';
import {
  buildAlbumTree,
  folderPathsOf,
  nodeKey,
  renameFolderInOrder,
  reorder,
  type AlbumTreeNode,
} from './album-tree.ts';

const names = (nodes: AlbumTreeNode[]) => nodes.map((node) => (node.kind === 'folder' ? `${node.name}/` : node.name));

describe('buildAlbumTree', () => {
  it('nests albums by the " / " separated folder path in their name', () => {
    const reunion = factory.album({ albumName: 'Events / 2018.3聚会 / 聚会当天' });
    const party = factory.album({ albumName: 'Events / 2021.5露营' });
    const vlogs = factory.album({ albumName: 'Vlogs' });

    const tree = buildAlbumTree([reunion, party, vlogs]);

    expect(names(tree)).toEqual(['Events/', 'Vlogs']);
    const events = tree[0] as Extract<AlbumTreeNode, { kind: 'folder' }>;
    expect(events.path).toBe('Events');
    expect(events.albumCount).toBe(2);
    expect(names(events.children)).toEqual(['2018.3聚会/', '2021.5露营']);
    const reunionFolder = events.children.at(0) as Extract<AlbumTreeNode, { kind: 'folder' }>;
    expect(reunionFolder.path).toBe('Events / 2018.3聚会');
    expect(reunionFolder.children).toEqual([{ kind: 'album', name: '聚会当天', album: reunion }]);
  });

  it('lists folders first, then albums, newest first by the date in their name (else their newest photo)', () => {
    const tree = buildAlbumTree([
      factory.album({ albumName: 'Family Scans / August, 2010' }),
      factory.album({ albumName: 'Family Scans / July, 2011' }),
      factory.album({ albumName: 'Family Scans / November, 2010' }),
      factory.album({ albumName: 'Family Scans / Janvier, 2010' }),
      factory.album({ albumName: 'Family Scans / Empty' }),
      // the date in the name wins over the photos inside (one old photo must not move the album)
      factory.album({ albumName: 'Traveling / 2018.12环岛', startDate: '2001-01-01T00:00:00.000Z' }),
      factory.album({ albumName: 'Traveling / 2015.07雾松岭' }),
      factory.album({ albumName: 'Traveling / 2024.06 松林坡' }),
      factory.album({ albumName: 'Traveling / 2018.3聚会' }),
      factory.album({ albumName: '截屏', endDate: '2015-01-01T00:00:00.000Z' }),
      factory.album({ albumName: 'Vlogs', endDate: '2024-06-01T00:00:00.000Z' }),
      factory.album({ albumName: 'Archive / old' }),
    ]);

    // folders by their newest album
    expect(names(tree)).toEqual(['Traveling/', 'Family Scans/', 'Archive/', 'Vlogs', '截屏']);
    const scans = tree[1] as Extract<AlbumTreeNode, { kind: 'folder' }>;
    expect(names(scans.children)).toEqual(['July, 2011', 'November, 2010', 'August, 2010', 'Janvier, 2010', 'Empty']);
    const traveling = tree[0] as Extract<AlbumTreeNode, { kind: 'folder' }>;
    expect(names(traveling.children)).toEqual(['2024.06 松林坡', '2018.12环岛', '2018.3聚会', '2015.07雾松岭']);
  });

  it('sorts names with numbers in numeric order', () => {
    const tree = buildAlbumTree([
      factory.album({ albumName: 'Trips / 10' }),
      factory.album({ albumName: 'Trips / 9' }),
      factory.album({ albumName: 'Archive 10 / a' }),
      factory.album({ albumName: 'Archive 9 / a' }),
    ]);

    expect(names(tree)).toEqual(['Archive 9/', 'Archive 10/', 'Trips/']);
    expect(names((tree[2] as Extract<AlbumTreeNode, { kind: 'folder' }>).children)).toEqual(['9', '10']);
  });

  it('keeps an album and a folder with the same name side by side', () => {
    const tree = buildAlbumTree([factory.album({ albumName: 'Trips' }), factory.album({ albumName: 'Trips / Italy' })]);

    expect(names(tree)).toEqual(['Trips/', 'Trips']);
  });

  it('ignores empty path segments and surrounding spaces', () => {
    const tree = buildAlbumTree([factory.album({ albumName: ' Trips /  / Italy ' })]);

    expect(names(tree)).toEqual(['Trips/']);
    expect(names((tree[0] as Extract<AlbumTreeNode, { kind: 'folder' }>).children)).toEqual(['Italy']);
  });
});

describe('folderPathsOf', () => {
  it('returns every folder that contains the album, outermost first', () => {
    expect(folderPathsOf(factory.album({ albumName: 'Events / 2018.3聚会 / 聚会当天' }))).toEqual([
      'Events',
      'Events / 2018.3聚会',
    ]);
    expect(folderPathsOf(factory.album({ albumName: 'Vlogs' }))).toEqual([]);
  });
});

describe('custom order', () => {
  const north = factory.album({ albumName: 'Traveling / 2020.12北国' });
  const harbor = factory.album({ albumName: 'Traveling / 2015.08渔港' });
  const vlogs = factory.album({ albumName: 'Vlogs' });
  const screenshots = factory.album({ albumName: '截屏' });
  const reunion = factory.album({ albumName: 'Events / 聚会' });
  const albums = [north, harbor, vlogs, screenshots, reunion];

  it('puts sorted items first in the saved order and the rest after them in the default order', () => {
    const tree = buildAlbumTree(albums, {
      '': [`album:${screenshots.id}`, 'folder:Traveling'],
      Traveling: [`album:${north.id}`, `album:${harbor.id}`],
    });

    expect(names(tree)).toEqual(['Traveling/', 'Events/', '截屏', 'Vlogs']);
    expect(names((tree[0] as Extract<AlbumTreeNode, { kind: 'folder' }>).children)).toEqual([
      '2020.12北国',
      '2015.08渔港',
    ]);
  });

  it('keeps the folders above the albums even when the saved order lists an album first', () => {
    const tree = buildAlbumTree(albums, {
      '': [`album:${screenshots.id}`, 'folder:Traveling', 'folder:Events'],
    });

    expect(names(tree)).toEqual(['Traveling/', 'Events/', '截屏', 'Vlogs']);
  });

  it('moves an album before or after another one', () => {
    const tree = buildAlbumTree(albums);
    // by default the folder with the newest album first, then the albums newest first
    expect(names(tree)).toEqual(['Traveling/', 'Events/', 'Vlogs', '截屏']);

    const after = reorder({}, '', tree, `album:${vlogs.id}`, `album:${screenshots.id}`, true);
    expect(names(buildAlbumTree(albums, after))).toEqual(['Traveling/', 'Events/', '截屏', 'Vlogs']);

    const before = reorder(
      after,
      '',
      buildAlbumTree(albums, after),
      `album:${vlogs.id}`,
      `album:${screenshots.id}`,
      false,
    );
    expect(names(buildAlbumTree(albums, before))).toEqual(['Traveling/', 'Events/', 'Vlogs', '截屏']);
  });

  it('places an album coming from another folder next to the target', () => {
    const traveling = (buildAlbumTree(albums)[0] as Extract<AlbumTreeNode, { kind: 'folder' }>).children;

    const order = reorder({}, 'Traveling', traveling, `album:${vlogs.id}`, `album:${north.id}`, false);

    expect(order.Traveling).toEqual([`album:${vlogs.id}`, `album:${north.id}`, `album:${harbor.id}`]);
  });

  it('keeps the order of a renamed folder and its subfolders', () => {
    const order = renameFolderInOrder(
      {
        '': ['album:v', 'folder:Events'],
        Events: ['folder:2017', 'album:a'],
        'Events / 2017': ['album:b'],
        Other: ['album:c'],
      },
      'Events',
      '活动',
    );

    expect(order).toEqual({
      '': ['album:v', 'folder:活动'],
      活动: ['folder:2017', 'album:a'],
      '活动 / 2017': ['album:b'],
      Other: ['album:c'],
    });
  });

  it('names folders and albums for the order', () => {
    const [events] = buildAlbumTree([reunion]);
    expect(nodeKey(events)).toBe('folder:Events');
    expect(nodeKey((events as Extract<AlbumTreeNode, { kind: 'folder' }>).children.at(0)!)).toBe(`album:${reunion.id}`);
  });
});
