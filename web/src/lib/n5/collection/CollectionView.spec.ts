import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
import CollectionView from '#lib/n5/collection/CollectionView.svelte';
import type { CollectionDetail } from '#lib/n5/collection/collections.svelte.ts';
import { footageSpaces } from '#lib/n5/footage-spaces.svelte.ts';
import { toTimelineAsset } from '#lib/utils/timeline-util.ts';
import { factory } from '#test/unit/factories.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen, settled } from '#test/unit/n5/dom.ts';
import { useNavigation } from '#test/unit/n5/navigation.ts';
import { AssetTypeEnum } from '@immich/sdk';
import { toastManager } from '@immich/ui';
import { tick } from 'svelte';
// the real stylesheet, so positioning and stacking behave like on the site
import '../../../app.css';

const goto = useNavigation('/footage/collections/c1');

const INTERNAL = 'internal-user';
const clip = factory.asset({ id: 'clip', ownerId: INTERNAL, type: AssetTypeEnum.Video, isFavorite: false });
const photo = factory.asset({ id: 'photo', type: AssetTypeEnum.Image, isFavorite: false });
const clip2 = factory.asset({ id: 'clip2', ownerId: INTERNAL, type: AssetTypeEnum.Video, isFavorite: false });
const collection: CollectionDetail = {
  id: 'c1',
  name: '海岸徒步精选',
  coverAssetId: 'clip',
  footageCount: 2,
  photoCount: 1,
  durationMs: 65_000,
  updatedAt: '2015-11-15T00:00:00.000Z',
  assets: [clip, photo, clip2],
};

const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await tick();
    await Promise.resolve();
  }
};

describe('CollectionView', () => {
  const fetchMock = vi.fn();
  const onReload = vi.fn();
  const onPick = vi.fn();
  const sent = (method: string) =>
    fetchMock.mock.calls
      .filter(([, init]) => init?.method === method)
      .map(([url, init]) => [url, init.body ? JSON.parse(init.body) : undefined]);

  const show = async (value: CollectionDetail = collection) => {
    await renderWithTooltips(CollectionView, { collection: value, onReload, onPick });
    await settle();
  };

  beforeEach(() => {
    footageSpaces.spaces = [{ id: 'space-1', name: '素材', ownerUserId: INTERNAL, folders: [] }];
    assetMultiSelectManager.clear();
    onReload.mockReset();
    onPick.mockReset();
    fetchMock.mockReset().mockImplementation((_: string, init?: RequestInit) =>
      Promise.resolve({
        ok: true,
        status: init?.method === 'DELETE' && !init.body ? 204 : 200,
        json: () => Promise.resolve(init?.method === 'DELETE' ? { removed: 1 } : init?.method ? {} : []),
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(toastManager, 'success').mockImplementation(() => {});
  });

  afterEach(() => {
    assetMultiSelectManager.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the name, the counts and the total duration', async () => {
    await show();

    expect(screen.getByRole('heading', { name: '海岸徒步精选' })).toBeInTheDocument();
    expect(screen.getByText('Footage 2 · Library 1 · 1:05')).toBeInTheDocument();
  });

  it('marks footage green and photos purple', async () => {
    await show();

    await vi.waitFor(() => expect(document.querySelectorAll('[data-n5-badge]')).toHaveLength(3));
    const badges = [...document.querySelectorAll<HTMLElement>('[data-n5-badge]')];
    expect(badges.map((badge) => [badge.dataset.n5Badge, badge.textContent?.trim()])).toEqual([
      ['footage', 'Footage'],
      ['photo', 'Photo'],
      ['footage', 'Footage'],
    ]);
  });

  it('keeps the badges under whatever covers the grid, like the phone sidebar', async () => {
    await show();
    await vi.waitFor(() => expect(document.querySelectorAll('[data-n5-badge]')).toHaveLength(3));
    const badge = document.querySelector<HTMLElement>('[data-n5-badge]')!;
    badge.style.pointerEvents = 'auto'; // hit testing skips pointer-events: none
    badge.scrollIntoView({ block: 'center' });
    const { left, top, width, height } = badge.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;

    // drawn over its own thumbnail
    const stack = document.elementsFromPoint(x, y);
    expect(stack.indexOf(badge)).toBeLessThan(
      stack.indexOf(badge.parentElement!.querySelector('[data-thumbnail-focus-container]')!),
    );

    // the sidebar is z-1 in the page layout; the badge must not show through it
    const sidebar = document.createElement('div');
    sidebar.style.cssText = 'position: fixed; inset: 0; z-index: 1; background: white';
    document.body.append(sidebar);
    try {
      const covered = document.elementsFromPoint(x, y);
      expect(covered.indexOf(sidebar)).toBeLessThan(covered.indexOf(badge));
    } finally {
      sidebar.remove();
    }
  });

  it('says how to fill an empty collection', async () => {
    await show({ ...collection, footageCount: 0, photoCount: 0, durationMs: 0, assets: [] });

    expect(screen.getByText('Nothing here yet. Use Add to put footage or photos in.')).toBeInTheDocument();
  });

  it.each([
    ['From footage', 'footage'],
    ['From the photo library', 'library'],
  ])('adds %s', async (option, source) => {
    await show();

    await fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await settle();
    await fireEvent.click(screen.getByText(option));

    expect(onPick).toHaveBeenCalledWith(source);
  });

  it('removes the selected items from the collection', async () => {
    await show();
    assetMultiSelectManager.selectAssets([toTimelineAsset(photo), toTimelineAsset(clip2)]);
    await settle();

    await fireEvent.click(screen.getByRole('button', { name: 'Remove from collection' }));
    await vi.waitFor(() => expect(onReload).toHaveBeenCalled());

    expect(sent('DELETE')).toEqual([['/api/n5/collections/c1/assets', { assetIds: ['photo', 'clip2'] }]]);
    expect(toastManager.success).toHaveBeenCalledWith('Removed 1');
    expect(assetMultiSelectManager.selectionActive).toBe(false);
  });

  it('keeps the selection bar at the bottom of the screen after you scroll down (Amber: every selection bar floats there)', async () => {
    const many = Array.from({ length: 24 }, (_, i) => factory.asset({ id: `p${i}`, type: AssetTypeEnum.Image }));
    const { container } = await renderWithTooltips(CollectionView, {
      collection: { ...collection, assets: many },
      onReload,
      onPick,
    });
    // like the page layout: the content is an absolutely positioned area under the header that scrolls
    container.style.cssText = 'position: absolute; top: 64px; left: 0; right: 0; height: 300px; overflow-y: auto';
    await settle();
    assetMultiSelectManager.selectAssets([toTimelineAsset(many[0])]);
    await settle();

    container.scrollTop = container.scrollHeight;
    await settle();

    expect(container.scrollTop).toBeGreaterThan(200);
    settled();
    const { top } = screen.getByRole('button', { name: 'Remove from collection' }).getBoundingClientRect();
    expect(top).toBeGreaterThan(innerHeight - 260);
    expect(top).toBeLessThan(innerHeight);
  });

  it('sets a single selected item as the cover', async () => {
    await show();
    assetMultiSelectManager.selectAssets([toTimelineAsset(photo), toTimelineAsset(clip2)]);
    await settle();
    expect(screen.queryByRole('button', { name: 'Set as cover' })).toBeNull();

    assetMultiSelectManager.removeAssetFromMultiselectGroup('clip2');
    await settle();
    await fireEvent.click(screen.getByRole('button', { name: 'Set as cover' }));
    await vi.waitFor(() => expect(onReload).toHaveBeenCalled());

    expect(sent('PATCH')).toEqual([['/api/n5/collections/c1', { coverAssetId: 'photo' }]]);
  });

  it('renames the collection from its menu', async () => {
    await show();

    await fireEvent.click(screen.getByRole('button', { name: 'Collection options' }));
    await settle();
    await fireEvent.click(screen.getByText('Rename'));
    await settle();
    await fireEvent.input(screen.getByRole('textbox'), { target: { value: '海岸' } });
    await fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    await vi.waitFor(() => expect(onReload).toHaveBeenCalled());

    expect(sent('PATCH')).toEqual([['/api/n5/collections/c1', { name: '海岸' }]]);
  });

  it('deletes the collection after you confirm', async () => {
    await show();

    await fireEvent.click(screen.getByRole('button', { name: 'Collection options' }));
    await settle();
    await fireEvent.click(screen.getByText('Delete collection'));
    await settle();
    expect(
      screen.getByText('Delete the collection 海岸徒步精选? The footage and photos in it are not touched.'),
    ).toBeInTheDocument();
    // upstream strings show as their keys in unit tests
    await fireEvent.click(screen.getByRole('button', { name: 'delete' }));
    await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/footage/collections'));

    expect(sent('DELETE')).toEqual([['/api/n5/collections/c1', undefined]]);
  });
});
