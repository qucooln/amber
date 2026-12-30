import { AssetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
import CollectionPicker from '#lib/n5/collection/CollectionPicker.svelte';
import { factory } from '#test/unit/factories.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { AssetVisibility } from '@immich/sdk';
import { tick } from 'svelte';

vi.mock('$app/state', () => ({
  page: { route: { id: null }, url: new URL('http://localhost/footage/collections/c1'), params: {} },
}));

const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await tick();
    await Promise.resolve();
  }
};

describe('CollectionPicker', () => {
  const onAdd = vi.fn();
  const onClose = vi.fn();
  let manager: AssetMultiSelectManager;

  const show = async () => {
    await renderWithTooltips(CollectionPicker, {
      name: '海岸徒步精选',
      options: { visibility: AssetVisibility.Timeline, withStacked: true },
      assetInteraction: manager,
      onAdd,
      onClose,
    });
    await settle();
  };

  beforeEach(() => {
    manager = new AssetMultiSelectManager();
    onAdd.mockReset().mockResolvedValue(undefined);
    onClose.mockReset();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('[]', { headers: { 'Content-Type': 'application/json' } }))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks what to add to the collection', async () => {
    await show();

    expect(screen.getByText('Add to 海岸徒步精选')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
  });

  it('adds what you selected', async () => {
    await show();
    manager.selectAssets([factory.timelineAsset({ id: 'a1' }), factory.timelineAsset({ id: 'a2' })]);
    await settle();

    await fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(onAdd).toHaveBeenCalledWith(['a1', 'a2']);
  });
});
