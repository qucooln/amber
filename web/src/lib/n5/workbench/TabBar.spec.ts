import { setPath, useNavigation } from '#test/unit/n5/navigation.ts';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import '../../../app.css';
import { lensBar } from '../lens/lens-bar.svelte.ts';
import TabBar from './TabBar.svelte';

useNavigation();

const UUID = '7c1e2f4a-93b6-4d08-a5e1-6b2f0c9d3e47';
const tabs = () => [...document.querySelectorAll<HTMLAnchorElement>('[data-n5-tabbar] a')];
const levels = () => document.querySelector('[data-n5-lens-levels]');

describe('TabBar', () => {
  afterEach(() => {
    lensBar.goTo = undefined;
    lensBar.open = false;
    lensBar.level = 'all';
  });

  it('goes to the photos and the collections, in that order', async () => {
    await render(TabBar, { hidden: false });

    expect(tabs().map((tab) => tab.textContent!.trim())).toEqual(['Photos', 'Library']);
    expect(tabs().map((tab) => tab.getAttribute('href'))).toEqual(['/photos', '/library']);
    expect(tabs()[0].getAttribute('aria-current')).toBe('page');
  });

  it('lights the collections for the albums, the favorites and the trash', async () => {
    for (const pathname of ['/albums', '/favorites', '/trash']) {
      setPath(pathname);
      const { unmount } = await render(TabBar, { hidden: false });
      expect(document.querySelector('[data-n5-tabbar] a[aria-current="page"]')!.getAttribute('href')).toBe('/library');
      await unmount();
    }
  });

  it('takes the taps on the capsule only (the photos beside it stay tappable)', async () => {
    await render(TabBar, { hidden: false });

    expect(getComputedStyle(document.querySelector('[data-n5-tabbar]')!).pointerEvents).toBe('none');
    expect(getComputedStyle(document.querySelector('[data-n5-tabs]')!).pointerEvents).not.toBe('none');
  });

  it('has no levels without the new photos page', async () => {
    await render(TabBar, { hidden: false });
    expect(levels()).toBeNull();
  });

  it('calls up the levels when the photos are tapped again, goes to the one picked, then puts them away', async () => {
    const goTo = vi.fn(async () => {});
    lensBar.goTo = goTo;
    await render(TabBar, { hidden: false });
    expect(levels()!.getAttribute('aria-hidden')).toBe('true');

    tabs()[0].click();
    await expect.poll(() => levels()!.getAttribute('aria-hidden')).toBe('false');
    await userEvent.click(document.querySelector('[data-n5-level="rings"]')!);

    expect(goTo).toHaveBeenCalledWith('rings');
    expect(lensBar.level).toBe('rings');
    // they stay a moment to see what was picked, then the tabs come back
    expect(levels()!.getAttribute('aria-hidden')).toBe('false');
    await expect.poll(() => levels()!.getAttribute('aria-hidden'), { timeout: 4000 }).toBe('true');
  });

  it('puts the levels away at once when the aperture is tapped', async () => {
    lensBar.goTo = vi.fn();
    await render(TabBar, { hidden: false });

    tabs()[0].click();
    await expect.poll(() => levels()!.getAttribute('aria-hidden')).toBe('false');
    tabs()[0].click();
    await expect.poll(() => levels()!.getAttribute('aria-hidden')).toBe('true');
  });

  it('stays out of full-screen tasks, selection, and pages outside the user area', async () => {
    setPath(`/photos/${UUID}`);
    const { rerender } = await render(TabBar, { hidden: false });
    expect(document.querySelector('[data-n5-tabbar]')).toBeNull();

    setPath('/photos');
    await rerender({ hidden: true });
    expect(document.querySelector('[data-n5-tabbar]:not([inert])')).toBeNull();
    await expect.poll(() => document.querySelector('[data-n5-tabbar]')).toBeNull();

    setPath('/admin/users');
    await rerender({ hidden: false });
    expect(document.querySelector('[data-n5-tabbar]')).toBeNull();
  });
});
