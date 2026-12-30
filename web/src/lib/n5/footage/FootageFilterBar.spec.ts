import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { tick } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
// the real stylesheet, so the menu is placed like on the site
import '../../../app.css';
import FootageBadge from './FootageBadge.svelte';
import FootageFilterBar from './FootageFilterBar.svelte';
import { emptyFilter, type FootageFilter, type FootageItem } from './footage-filter.ts';

const item = (overrides: Partial<FootageItem> = {}): FootageItem => ({
  id: 'clip',
  width: 3840,
  height: 2160,
  fps: 59.94,
  color: 'dlog',
  camera: 'Pocket 4P',
  durationMs: 98_440,
  rating: null,
  takenAt: '2015-10-17T19:20:28.000Z',
  folder: '青岚&白屿_201510',
  dir: '/footage/video/青岚&白屿_201510',
  size: 1_000_000,
  collectionIds: [],
  ...overrides,
});

const items = [
  item({ id: 'a' }),
  item({ id: 'b' }),
  item({ id: 'c', color: 'hlg', camera: 'iPhone 15 Pro Max', fps: 29.97 }),
];

const show = async (filter: FootageFilter = emptyFilter()) => {
  const onChange = vi.fn();
  await render(FootageFilterBar, { items, filter, collectionNames: new Map(), onChange });
  return onChange;
};

describe('FootageBadge', () => {
  const text = (selector: string) =>
    [...document.querySelectorAll(`[data-n5-footage-badge] ${selector}`)].map((node) => node.textContent?.trim());

  it('shows the camera, resolution and frame rate, and log footage in a yellow chip, like the photo library', async () => {
    await render(FootageBadge, { item: item() });

    expect(text('[data-n5-badge-device]')).toEqual(['Pocket 4P']);
    expect(text('[data-n5-badge-spec]')).toEqual(['4K60']);
    expect(text('[data-n5-badge-chip="log"]')).toEqual(['D-Log']);
  });

  it('shows no chip for standard footage', async () => {
    await render(FootageBadge, { item: item({ color: 'sdr', width: 1920, height: 1080, fps: 25 }) });

    expect(text('[data-n5-badge-spec]')).toEqual(['1080p25']);
    expect(document.querySelector('[data-n5-badge-chip]')).toBeNull();
  });

  it('draws nothing until the clip is known', async () => {
    await render(FootageBadge, { item: undefined });

    expect(document.querySelector('[data-n5-footage-badge]')).toBeNull();
  });
});

describe('FootageFilterBar', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['a phone', 390, 844],
    ['a computer', 1280, 800],
  ])('opens the menu right under its chip on %s', async (_, width, height) => {
    await page.viewport(width, height);
    await show();

    const chip = document.querySelector('[data-n5-filter="color"]')!;
    await fireEvent.click(chip);

    const menu = document.querySelector('[data-n5-filter-menu="color"]')!.getBoundingClientRect();
    const anchor = chip.getBoundingClientRect();
    expect(menu.top).toBeGreaterThanOrEqual(anchor.bottom);
    expect(menu.top).toBeLessThanOrEqual(anchor.bottom + 8);
    expect(menu.left).toBeGreaterThanOrEqual(0);
    expect(menu.right).toBeLessThanOrEqual(width);
  });

  it('offers only the filters that have a choice to make', async () => {
    await show();

    const chips = [...document.querySelectorAll('[data-n5-filter]')].map(
      (chip) => (chip as HTMLElement).dataset.n5Filter,
    );
    // everything is 4K, in one folder and one month, unrated and in no collection
    expect(chips).toEqual(['camera', 'fps', 'color']);
  });

  it('lists the choices with how many clips each would show', async () => {
    await show();

    await fireEvent.click(document.querySelector('[data-n5-filter="color"]')!);

    const menu = document.querySelector('[data-n5-filter-menu="color"]')!;
    const options = [...menu.querySelectorAll('[role="menuitemcheckbox"]')];
    // label, then the count
    expect(options.map((option) => option.textContent?.replaceAll(/\s/g, ''))).toEqual(['D-Log2', 'HLG1']);
  });

  it('adds a choice to the filter', async () => {
    const onChange = await show();

    await fireEvent.click(document.querySelector('[data-n5-filter="color"]')!);
    await fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /HLG/ }));

    expect(onChange).toHaveBeenCalledWith({ ...emptyFilter(), color: ['hlg'] });
  });

  it('shows what is chosen on the chip and can clear everything', async () => {
    const onChange = await show({ ...emptyFilter(), color: ['dlog'] });

    expect(document.querySelector('[data-n5-filter="color"]')?.textContent).toContain('D-Log');
    await fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));

    expect(onChange).toHaveBeenCalledWith(emptyFilter());
  });

  it('searches once you stop typing', async () => {
    vi.useFakeTimers();
    const onChange = await show();

    await fireEvent.input(screen.getByRole('searchbox', { name: 'Search footage' }), { target: { value: '海边' } });
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    await tick();

    expect(onChange).toHaveBeenCalledWith({ ...emptyFilter(), q: '海边' });
  });
});
