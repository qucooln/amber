import { factory } from '#test/unit/factories.ts';
import { test } from '#test/unit/fixtures.ts';
import { beforeEach, expect } from 'vitest';
import { page } from 'vitest/browser';
import '../../../../app.css';
import Page from './+page.svelte';
import { load } from './+page.ts';

beforeEach(async () => {
  await page.viewport(1280, 720);
});

// n5 (Amber): a folder of albums as a page under the albums tab
test('shows the albums in the folder and the folders under it, with the way back', async ({
  data,
  render,
  router,
  app,
}) => {
  data.addAlbums(factory.album({ albumName: 'Traveling / Italy' }));
  data.addAlbums(factory.album({ albumName: 'Traveling / 2025 / Iceland' }));
  data.addAlbums(factory.album({ albumName: 'Pets' }));
  await router.goto('/albums/folder?path=Traveling');

  await render(Page, load);

  await expect.element(page.getByRole('heading', { level: 1 })).toHaveTextContent('Traveling');
  await expect.element(app.albums.card('Traveling / Italy')).toBeVisible();
  expect(document.querySelector('[data-n5-folder-tile]')!.getAttribute('href')).toBe(
    '/albums/folder?path=Traveling+%2F+2025',
  );
  await expect.element(app.albums.card('Pets')).not.toBeInTheDocument();
  expect(document.querySelector('[data-n5-header-meta]')!.textContent).toMatch(/^2 albums · \d+ items$/);
  const breadcrumb = document.querySelector('[data-n5-breadcrumb] a')!;
  expect(breadcrumb.getAttribute('href')).toBe('/albums');
});
