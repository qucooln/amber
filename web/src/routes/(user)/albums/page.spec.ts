import { Route } from '#lib/route.ts';
import { factory } from '#test/unit/factories.ts';
import { test } from '#test/unit/fixtures.ts';
import { beforeEach, expect } from 'vitest';
import { page } from 'vitest/browser';
import '../../../app.css';
import Page from './+page.svelte';
import { load } from './+page.ts';

// n5: the shell hides the sidebar and desktop actions below md, so tests run at a desktop size unless they say otherwise
beforeEach(async () => {
  await page.viewport(1280, 720);
});

test('lists the albums with their sharing state', async ({ data, render, app }) => {
  data.addAlbums(factory.album({ albumName: 'Holiday', shared: false }));
  data.addAlbums(factory.album({ albumName: 'Team', shared: true }));

  await render(Page, load);

  await expect.element(app.albums.card('Holiday').getByText('shared', { exact: true })).not.toBeInTheDocument();
  await expect.element(app.albums.card('Team').getByText('shared', { exact: true })).toBeVisible();
});

// n5: an album without a thumbnail shows a quiet picture icon in its square (AlbumTile), not upstream's placeholder image
test('shows a cover for an album without a thumbnail', async ({ data, render, app }) => {
  data.addAlbums(factory.album({ albumName: 'Empty', albumThumbnailAssetId: null }));

  await render(Page, load);

  await expect.element(app.albums.card('Empty')).toBeVisible();
  expect(app.albums.card('Empty').element().querySelector('[data-n5-no-cover]')).not.toBeNull();
});

// n5: the sidebar lists every album as a folder tree (upstream: the three most recently updated albums)
test('sidebar lists every album', async ({ data, render, settle, app }) => {
  const albums = [
    factory.album({ albumName: 'Oldest', updatedAt: '2024-01-01T00:00:00Z' }),
    factory.album({ albumName: 'Second', updatedAt: '2024-01-09T00:00:01Z' }),
    factory.album({ albumName: 'Newest', updatedAt: '2024-01-10T00:00:00Z' }),
    factory.album({ albumName: 'Third', updatedAt: '2024-01-09T00:00:00Z' }),
  ];
  data.addAlbums(albums);

  await render(Page, load);
  await settle();

  const albumLinks = app.sidebar.links.elements().map((link) => link.getAttribute('href')!);
  expect(albumLinks.filter((href) => href.startsWith('/albums/')).toSorted()).toEqual(
    albums.map((album) => Route.viewAlbum(album)).toSorted(),
  );
});

test('creating an album navigates to it', async ({ router, render, settle, api }) => {
  await router.goto(Route.albums());
  await render(Page, load);

  // n5: on a computer «new» is a menu: an album or a folder
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Album', exact: true }).click();
  await settle();

  expect(api.createAlbum).toHaveBeenCalled();
  expect(router.url.pathname).toMatch(/^\/albums\/[0-9a-f-]+$/);
});

// n5: Amber has no drawer: on a narrow screen there is no sidebar at all, the tab bar and the library page take its place
test('there is no sidebar on a narrow screen', async ({ render, app }) => {
  await page.viewport(500, 800);

  await render(Page, load);

  expect(app.sidebar.root.element()).not.toBeVisible();
  await page.viewport(1280, 720);
});

// n5 (Amber): the albums tab: pinned (favorites by default), folders as mosaics, then albums
test('pins favorites on top by default', async ({ data, render }) => {
  data.addAlbums(factory.album({ albumName: 'Holiday' }));

  await render(Page, load);

  await expect
    .poll(() => document.querySelector('[data-n5-pinned] [data-n5-favorites-tile]')?.getAttribute('href'))
    .toBe('/favorites');
});

test('shows a folder as one tile and keeps its albums inside it', async ({ data, render, app }) => {
  data.addAlbums(factory.album({ albumName: 'Traveling / Italy' }));
  data.addAlbums(factory.album({ albumName: 'Traveling / Iceland' }));
  data.addAlbums(factory.album({ albumName: 'Pets' }));

  await render(Page, load);

  await expect.element(app.albums.card('Pets')).toBeVisible();
  const folders = document.querySelectorAll('[data-n5-folders] [data-n5-folder-tile]');
  expect([...folders].map((folder) => folder.getAttribute('href'))).toEqual(['/albums/folder?path=Traveling']);
  expect(document.querySelector('[data-n5-albums] [title="Traveling / Italy"]')).toBeNull();
});

test('shows only the shared albums under «shared»', async ({ data, render, app }) => {
  data.addAlbums(factory.album({ albumName: 'Holiday', shared: false }));
  data.addAlbums(factory.album({ albumName: 'Team', shared: true }));

  await render(Page, load);
  await page.getByRole('radio', { name: 'Shared' }).click();

  await expect.element(app.albums.card('Team')).toBeVisible();
  await expect.element(app.albums.card('Holiday')).not.toBeInTheDocument();
  await page.getByRole('radio', { name: 'All' }).click();
});
