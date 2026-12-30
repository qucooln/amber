import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
import { queryClient } from '#lib/queries/client.ts';
import { factory } from '#test/unit/factories.ts';
import { setPath, useNavigation } from '#test/unit/n5/navigation.ts';
import { get } from 'svelte/store';
import { render } from 'vitest-browser-svelte';
import '../../../app.css';
import { lensBar } from '../lens/lens-bar.svelte.ts';
import { userSettings } from '../settings/user-settings.svelte.ts';
import { albumOrder, sidebarAlbums } from '../sidebar-albums.svelte';
import AppSidebar from './AppSidebar.svelte';
import { sidebarCounts } from './sidebar-counts.svelte.ts';
import { sidebarOpen } from './sidebar-open.ts';

useNavigation();

const links = () =>
  [...document.querySelectorAll<HTMLAnchorElement>('[data-n5-sidebar] a[data-n5-nav]')].map((link) =>
    link.getAttribute('href'),
  );

beforeEach(() => {
  queryClient.setQueryData(getAllAlbumsQuery().queryKey, []);
  sidebarAlbums.albums = [];
  albumOrder.value = {};
});

describe('AppSidebar', () => {
  it('puts browsing before the album tree without losing editing, sharing or utilities', async () => {
    await render(AppSidebar, {});

    expect(links()).toEqual([
      '/photos',
      '/memories',
      '/favorites',
      '/recently-added',
      '/people',
      '/places',
      '/map',
      '/tags',
      '/albums',
      '/import',
      '/projects',
      '/sharing',
      '/shared-links',
      '/folders',
      '/utilities/duplicates',
      '/utilities/large-files',
      '/archive',
      '/locked',
      '/trash',
      '/utilities',
    ]);
    expect(document.querySelector<HTMLAnchorElement>('[data-n5-account]')!.getAttribute('href')).toBe('/settings');
  });

  it('shows the page you are on even when it is under «more»', async () => {
    setPath('/trash');
    await render(AppSidebar, {});

    expect(document.querySelector('[data-n5-sidebar] a[aria-current="page"]')!.getAttribute('href')).toBe('/trash');
  });

  it('has the memories first in the directory, with how many there are today', async () => {
    sidebarCounts.memories = 3;
    await render(AppSidebar, {});

    const memories = document.querySelector<HTMLAnchorElement>('[data-n5-sidebar] a[href="/memories"]')!;
    expect(memories.textContent).toContain('3');
    delete sidebarCounts.memories;
  });

  it('marks where you are', async () => {
    setPath('/albums');
    await render(AppSidebar, {});

    expect(document.querySelector('[data-n5-sidebar] a[aria-current="page"]')!.getAttribute('href')).toBe('/albums');
  });
});

describe('AppSidebar on the photos page', () => {
  beforeEach(() => {
    localStorage.removeItem('n5-sidebar-photos-mode');
    lensBar.goTo = () => {};
    userSettings.value = { ...userSettings.value, lensPhotos: true };
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );
  });
  afterEach(() => {
    lensBar.goTo = undefined;
    userSettings.value = { ...userSettings.value, lensPhotos: false };
    vi.unstubAllGlobals();
  });

  const option = (key: string) =>
    document.querySelector<HTMLButtonElement>(`[data-n5-sidebar-mode-option="${CSS.escape(key)}"]`)!;

  it('opens the directory first, including the favorite photos lens and the guide', async () => {
    await render(AppSidebar, {});
    expect(option('directory').getAttribute('aria-checked')).toBe('true');
    expect(document.querySelector('[data-n5-sidebar-lenses]')).toBeNull();
    expect(links()).toContain('/photos?mark=fav');
    expect(document.querySelector('[data-n5-guide-open]')).not.toBeNull();
  });

  it('switches to the distributions and keeps the choice', async () => {
    const { unmount } = await render(AppSidebar, {});
    option('lenses').click();
    await vi.waitFor(() => expect(option('lenses').getAttribute('aria-checked')).toBe('true'));
    expect(document.querySelector('[data-n5-lensbar-loading]')).not.toBeNull();
    expect(links()).toEqual(['/photos']);
    await unmount();

    await render(AppSidebar, {});
    expect(document.querySelector('[data-n5-sidebar-lenses]')).not.toBeNull();
    option('directory').click();
    await vi.waitFor(() => expect(links()).toContain('/people'));
  });

  it('keeps the sidebar visibility preference for the top bar to reopen it', async () => {
    await render(AppSidebar, {});
    document.querySelector<HTMLButtonElement>('[data-n5-sidebar-hide]')!.click();
    expect(get(sidebarOpen)).toBe(false);
    expect(localStorage.getItem('n5-desk-sidebar-open')).toBe('false');
    sidebarOpen.set(true);
  });

  it('has no switch away from the photos page', async () => {
    setPath('/albums');
    await render(AppSidebar, {});

    expect(document.querySelector('[data-n5-sidebar-mode]')).toBeNull();
    expect(links()).toContain('/people');
  });
});

describe('AppSidebar width', () => {
  const aside = () => document.querySelector<HTMLElement>('[data-n5-sidebar]')!;
  const handle = () => document.querySelector<HTMLElement>('[data-n5-sidebar-resize]')!;
  const drag = (toX: number) => {
    const left = aside().getBoundingClientRect().left;
    handle().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: left + 248, pointerId: 1 }));
    handle().dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: left + toX, pointerId: 1 }));
    handle().dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: left + toX, pointerId: 1 }));
  };

  beforeEach(() => {
    localStorage.removeItem('n5-sidebar-width');
    document.body.replaceChildren();
  });

  it('is dragged wider or narrower by its edge, within bounds, and keeps the width', async () => {
    await render(AppSidebar, {});
    handle().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await vi.waitFor(() => expect(aside().getBoundingClientRect().width).toBe(248));

    drag(330);
    await vi.waitFor(() => expect(aside().getBoundingClientRect().width).toBe(330));
    expect(JSON.parse(localStorage.getItem('n5-sidebar-width')!)).toBe(330);

    drag(900);
    await vi.waitFor(() => expect(aside().getBoundingClientRect().width).toBe(480));
    drag(40);
    await vi.waitFor(() => expect(aside().getBoundingClientRect().width).toBe(200));
  });

  it('resets with a double click and can be resized with the keyboard', async () => {
    await render(AppSidebar, {});
    expect(handle().getAttribute('role')).toBe('separator');

    // the width is kept across pages (and tests): start from the default
    handle().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await vi.waitFor(() => expect(aside().getBoundingClientRect().width).toBe(248));

    handle().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await vi.waitFor(() => expect(aside().getBoundingClientRect().width).toBe(264));
    expect(handle().getAttribute('aria-valuenow')).toBe('264');

    handle().dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await vi.waitFor(() => expect(aside().getBoundingClientRect().width).toBe(200));
    handle().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await vi.waitFor(() => expect(aside().getBoundingClientRect().width).toBe(248));
  });
});

describe('AppSidebar album tree', () => {
  it('aligns top level albums with the all albums link', async () => {
    document.body.replaceChildren();
    queryClient.setQueryData(getAllAlbumsQuery().queryKey, [factory.album({ albumName: 'Vlogs' })]);
    albumOrder.value = {};
    await render(AppSidebar, {});

    const albumsLink = document.querySelector('[data-n5-sidebar] a[href="/albums"] svg')!.getBoundingClientRect();
    const album = await vi.waitFor(() => {
      const thumb = document.querySelector('[data-n5-sidebar] a[title="Vlogs"] span.size-5');
      expect(thumb).not.toBeNull();
      return thumb!.getBoundingClientRect();
    });
    expect(Math.abs(album.left - albumsLink.left)).toBeLessThanOrEqual(1);
  });
});
