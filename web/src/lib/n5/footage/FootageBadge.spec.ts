import { render } from 'vitest-browser-svelte';
import FootageBadge from './FootageBadge.svelte';
import type { FootageItem } from './footage-filter.ts';

const item: FootageItem = {
  id: 'clip',
  width: 3840,
  height: 2160,
  fps: 59.94,
  color: 'dlog',
  camera: 'Pocket 4P',
  durationMs: 20_000,
  rating: null,
  takenAt: '2015-10-17T19:20:28.000Z',
  folder: '',
  dir: '',
  size: 1_000_000,
  collectionIds: [],
};

describe('FootageBadge', () => {
  it('sits at the bottom left', async () => {
    await render(FootageBadge, { item });

    expect(document.querySelector('[data-n5-library-badge]')!.className).toContain('bottom-1.5');
  });

  it('goes above the heart of a favorite, as on the timeline', async () => {
    await render(FootageBadge, { item, icons: 1 });

    expect(document.querySelector('[data-n5-library-badge]')!.className).toContain('bottom-9');
  });
});
