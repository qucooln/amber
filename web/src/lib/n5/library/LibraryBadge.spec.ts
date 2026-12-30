import { render } from 'vitest-browser-svelte';
import '../../../app.css';
import LibraryBadge from './LibraryBadge.svelte';
import { libraryBadges, resetLibraryBadges, showLibraryBadges } from './library-badges.svelte.ts';

// any CSS color as sRGB 0–255, read back from a painted pixel (Tailwind's colors are oklch)
const rgbOf = (value: string) => {
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
};

describe('LibraryBadge', () => {
  beforeEach(() => {
    resetLibraryBadges();
    showLibraryBadges.set(true);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ a: { device: 'α7R IVA', raw: true } }))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    showLibraryBadges.set(true);
  });

  it('shows the camera at the bottom left of the thumbnail, under the heart of a favorite', async () => {
    await render(LibraryBadge, { assetId: 'a', icons: 1 });

    await vi.waitFor(() =>
      expect(document.querySelector('[data-n5-badge-device]')?.textContent?.trim()).toBe('α7R IVA'),
    );
    expect(document.querySelector('[data-n5-badge-chip="raw"]')?.textContent?.trim()).toBe('RAW');
    expect(document.querySelector('[data-n5-library-badge]')!.getAttribute('title')).toBe('α7R IVA · RAW');
    expect(document.querySelector('[data-n5-library-badge]')!.className).toContain('bottom-9');
  });

  it('goes above both the heart and the archive box', async () => {
    libraryBadges.set('a', { device: 'α7R IVA' });

    await render(LibraryBadge, { assetId: 'a', icons: 2 });

    expect(document.querySelector('[data-n5-library-badge]')!.className).toContain('bottom-[4.25rem]');
  });

  it.each([
    ['a wide thumbnail: all of it', 300, true, true, true],
    ['a narrow one: only the chip (what picking clips needs most)', 120, true, false, true],
    ['a very narrow one: nothing', 60, false, false, false],
  ])('fits %s', async (_, width, badgeShown, cameraShown, chipShown) => {
    libraryBadges.set('a', {
      device: 'Pocket 4P',
      video: { width: 3840, height: 2160, fps: 60, color: 'dlog' },
    });
    const { container } = await render(LibraryBadge, { assetId: 'a' });
    // the rendered component stands in for a thumbnail of this width
    container.style.cssText = `position: relative; width: ${width}px; height: 100px`;
    await new Promise((resolve) => requestAnimationFrame(resolve));

    const shown = (selector: string) => {
      const node = document.querySelector<HTMLElement>(selector)!;
      return (
        getComputedStyle(node).display !== 'none' &&
        getComputedStyle(node.closest('[data-n5-library-badge]')!).display !== 'none'
      );
    };
    expect(shown('[data-n5-library-badge]')).toBe(badgeShown);
    expect(shown('[data-n5-badge-device]')).toBe(cameraShown);
    expect(shown('[data-n5-badge-chip="log"]')).toBe(chipShown);
    // the user's colors for what stands out (repeatedly asked for, never neutralize them): log footage yellow
    if (chipShown) {
      const [r, g, b] = rgbOf(getComputedStyle(document.querySelector('[data-n5-badge-chip="log"]')!).backgroundColor);
      expect(r > 200 && g > 180 && b < 140).toBe(true);
    }
  });

  it('draws each format in its own color: D-Log yellow, Dolby Vision purple', async () => {
    libraryBadges.set('a', {
      device: 'iPhone 15 Pro Max',
      video: { width: 3840, height: 2160, fps: 60, color: 'dolby-vision' },
    });
    await render(LibraryBadge, { assetId: 'a' });
    const chip = await vi.waitFor(() => {
      const node = document.querySelector<HTMLElement>('[data-n5-badge-chip="dolby-vision"]');
      expect(node).not.toBeNull();
      return node!;
    });
    const [r, g, b] = rgbOf(getComputedStyle(chip).backgroundColor);
    expect(b > g && r > g && b > 180).toBe(true);
  });

  it('keeps the camera on a narrow thumbnail when there is no chip', async () => {
    libraryBadges.set('a', { device: 'DJI', video: { width: 1920, height: 1080, fps: 60, color: null } });
    const { container } = await render(LibraryBadge, { assetId: 'a' });
    container.style.cssText = 'position: relative; width: 120px; height: 100px';
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(getComputedStyle(document.querySelector('[data-n5-badge-device]')!).display).not.toBe('none');
    expect(getComputedStyle(document.querySelector('[data-n5-badge-spec]')!).display).toBe('none');
  });

  it('shows nothing when it is turned off', async () => {
    showLibraryBadges.set(false);
    libraryBadges.set('a', { device: 'α7R IVA' });

    await render(LibraryBadge, { assetId: 'a' });

    expect(document.querySelector('[data-n5-library-badge]')).toBeNull();
  });
});
