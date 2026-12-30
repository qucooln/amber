import CollectionList from '#lib/n5/collection/CollectionList.svelte';
import type { Collection } from '#lib/n5/collection/collections.svelte.ts';
import { screen } from '#test/unit/n5/dom.ts';
import { render } from 'vitest-browser-svelte';

const coastline: Collection = {
  id: 'c1',
  name: '海岸徒步精选',
  coverAssetId: 'clip',
  footageCount: 12,
  photoCount: 3,
  durationMs: 754_000,
  updatedAt: '2015-11-15T00:00:00.000Z',
};
const empty: Collection = { ...coastline, id: 'c2', name: '空的', coverAssetId: null, footageCount: 0, photoCount: 0 };

describe('CollectionList', () => {
  it('shows each collection with its cover and counts', async () => {
    await render(CollectionList, { list: [coastline, empty] });

    const card = screen.getByRole('link', { name: /海岸徒步精选/ });
    expect(card).toHaveAttribute('href', '/footage/collections/c1');
    expect(card.querySelector('img')?.getAttribute('src')).toContain('/assets/clip/thumbnail');
    expect(card.textContent).toContain('Footage 12 · Library 3 · 12:34');
    expect(screen.getByRole('link', { name: /空的/ }).querySelector('img')).toBeNull();
  });

  it('explains collections when you have none', async () => {
    await render(CollectionList, { list: [] });

    expect(
      screen.getByText('No collections yet. Make one and put the footage and photos you picked out in it.'),
    ).toBeInTheDocument();
  });
});
