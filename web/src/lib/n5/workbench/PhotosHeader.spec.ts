import { test } from '#test/unit/fixtures.ts';
import { render } from 'vitest-browser-svelte';
import PhotosHeader from './PhotosHeader.svelte';

describe('PhotosHeader', () => {
  test('shows how many photos and videos the library holds', async ({ api }) => {
    api.on({ getAssetStatistics: () => ({ json: { images: 61_384, videos: 4127, total: 65_511 } }) });
    await render(PhotosHeader, { selected: 0 });

    expect(document.querySelector('h1')!.textContent).toBe('Photos');
    await expect
      .poll(() => document.querySelector('[data-n5-photos-stats]')?.textContent)
      .toBe('61,384 photos · 4,127 videos');
    expect(api.getAssetStatistics.calls[0].params).toMatchObject({ visibility: 'timeline' });
  });

  test('says how many are selected while selecting', async ({ api }) => {
    api.on({ getAssetStatistics: () => ({ json: { images: 1, videos: 0, total: 1 } }) });
    await render(PhotosHeader, { selected: 2 });

    expect(document.querySelector('[data-n5-photos-stats]')!.textContent).toBe('2 selected');
  });

  test('says where the photos are looking, and how many are there', async ({ api }) => {
    api.on({ getAssetStatistics: () => ({ json: { images: 1, videos: 0, total: 1 } }) });
    const place = { level: 'all', year: 2025, month: 12, count: 1234 } as const;
    await render(PhotosHeader, { selected: 0, place });

    const title = document.querySelector('[data-n5-photos-title]')!.textContent!;
    expect(title).toContain('2025');
    expect(title).not.toBe('Photos');
    expect(document.querySelector('[data-n5-photos-place]')!.textContent).toBe('1,234 items');
    expect(document.querySelector('[data-n5-photos-stats-short]')).toBeNull();
  });

  test('says so when filtered', async ({ api }) => {
    api.on({ getAssetStatistics: () => ({ json: { images: 1, videos: 0, total: 1 } }) });
    await render(PhotosHeader, { selected: 0, filtered: true });

    expect(document.querySelector('h1')!.textContent).toBe('Photos');
    expect(document.querySelector('[data-n5-photos-place]')!.textContent).toBe('Filtered');
  });
});
