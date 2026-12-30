import type { TimelineMonth } from '#lib/managers/timeline-manager/timeline-month.svelte.ts';
import { tick } from 'svelte';
import { render } from 'vitest-browser-svelte';
import DeskRuler from './DeskRuler.svelte';

const years = Array.from({ length: 6 }, (_, i) => ({
  year: 2026 - i,
  count: 1,
  head: i * 300,
  top: i * 300 + 24,
  bottom: i * 300 + 300,
  size: 80,
  rects: [],
  ticks: [],
}));

const month = (year: number, month: number, top: number) =>
  ({ yearMonth: { year, month }, top, assetsCount: 1 }) as TimelineMonth;

describe('DeskRuler', () => {
  let grid: HTMLElement;
  let content: HTMLElement;
  beforeEach(() => {
    grid = document.createElement('div');
    grid.style.cssText = 'height:400px;overflow:auto';
    content = document.createElement('section');
    content.style.height = '1800px';
    grid.append(content);
    document.body.append(grid);
  });
  afterEach(() => grid.remove());

  it('stays out of the way during programmatic movement and a short result set', async () => {
    await render(DeskRuler, { grid, years });
    grid.scrollTop = 100;
    grid.dispatchEvent(new Event('scroll'));
    await tick();
    const rail = document.querySelector<HTMLElement>('[data-n5-desk-ruler]')!;
    expect(getComputedStyle(rail).pointerEvents).toBe('none');
    grid.dispatchEvent(new WheelEvent('wheel', { deltaY: 10 }));
    await tick();
    expect(getComputedStyle(rail).pointerEvents).toBe('auto');
    content.style.height = '300px';
    await expect.poll(() => rail.isConnected).toBe(false);
  });

  it('keeps End pinned through a virtual resize, then releases on Home', async () => {
    await render(DeskRuler, { grid, years });
    const press = (key: string) => grid.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    press('End');
    expect(grid.scrollTop).toBe(1400);
    content.style.height = '2000px';
    await expect.poll(() => grid.scrollTop).toBe(1600);
    press('Home');
    expect(grid.scrollTop).toBe(0);
    content.style.height = '2100px';
    await new Promise(requestAnimationFrame);
    expect(grid.scrollTop).toBe(0);
  });

  const dragTimeline = async (months: TimelineMonth[]) => {
    await render(DeskRuler, { grid, months });
    grid.dispatchEvent(new WheelEvent('wheel', { deltaY: 10 }));
    await tick();
    const rail = document.querySelector<HTMLElement>('[data-n5-desk-ruler]')!;
    rail.setPointerCapture = vi.fn();
    const { top, height } = rail.getBoundingClientRect();
    const point = async (type: string, y: number) => {
      rail.dispatchEvent(new PointerEvent(type, { clientY: top + y, pointerId: 7 }));
      await tick();
    };
    await point('pointerdown', 0);
    const marks = [...rail.querySelectorAll<HTMLElement>('[data-n5-ruler-mark]')];
    return {
      height,
      labels: marks.map((el) => el.textContent),
      positions: marks.map((el) => Number(el.style.top.replace('px', ''))),
      bubble: () => rail.querySelector('[data-n5-ruler-bubble]')?.textContent,
      move: (y: number) => point('pointermove', y),
    };
  };

  it('labels January at its lower edge and only changes year below the mark', async () => {
    const { labels, positions, height, move, bubble } = await dragTimeline([
      month(2026, 12, 100), // memory above
      month(2026, 1, 450),
      month(2025, 12, 700.5),
      month(2025, 2, 920), // no January
      month(2023, 9, 1120), // no 2024
    ]);
    expect(labels).toEqual(['2026', '2025', '2023']);
    expect(positions[0]).toBeCloseTo((700.5 / 1400) * height);
    expect(positions[1]).toBeCloseTo((1120 / 1400) * height);
    expect(positions[2]).toBe(height);
    await move(positions[0] - 8);
    expect(bubble()).toContain('2026');
    await move(Math.ceil(positions[0]));
    expect(grid.scrollTop).toBeLessThan(700.5);
    expect(bubble()).toContain('2026');
    await move(positions[0] + 3);
    expect(bubble()).toContain('2025');
    await move(positions[1]);
    expect(bubble()).toContain('2025');
    await move(height);
    expect(grid.scrollTop).toBe(1400);
    await move(0);
    expect(grid.scrollTop).toBe(0);
  });

  it('skips crowded years without relabeling the neighboring ones', async () => {
    const { labels, positions, height } = await dragTimeline([
      month(2026, 3, 0),
      month(2025, 3, 350),
      month(2024, 3, 360),
      month(2021, 6, 1050),
    ]);
    expect(labels).toEqual(['2026', '2024', '2021']);
    expect(positions).toEqual([height / 4, (height * 3) / 4, height]);
  });

  it('keeps January at the upper edge in oldest-first order', async () => {
    const { labels, positions, height, move, bubble } = await dragTimeline([
      month(2024, 3, 0),
      month(2024, 9, 120),
      month(2026, 1, 350),
      month(2026, 8, 900),
    ]);
    expect(labels).toEqual(['2024', '2026']);
    expect(positions).toEqual([0, height / 4]);
    await move(positions[1]);
    expect(bubble()).toContain('2026');
  });

  it('preserves the grabbed position, tracks the year, and cancels back to the exact starting pixel', async () => {
    grid.scrollTop = 700;
    await render(DeskRuler, { grid, years });
    grid.dispatchEvent(new WheelEvent('wheel', { deltaY: 10 }));
    await tick();
    const rail = document.querySelector<HTMLElement>('[data-n5-desk-ruler]')!;
    const { top, height } = rail.getBoundingClientRect();
    // Synthetic events have no active hardware pointer.
    rail.setPointerCapture = vi.fn();
    const pointer = (type: string, y: number) =>
      rail.dispatchEvent(new PointerEvent(type, { clientY: top + y, pointerId: 7 }));
    pointer('pointerdown', height / 2 + 9);
    await tick();
    expect(grid.scrollTop).toBe(700);
    expect(rail.querySelectorAll('[data-n5-ruler-mark]')).toHaveLength(5);
    pointer('pointermove', height / 4 + 9);
    await tick();
    expect(grid.scrollTop).toBe(300);
    expect(rail.querySelector('[data-n5-ruler-bubble]')?.textContent).toContain('2025');
    pointer('pointermove', 8);
    expect(grid.scrollTop).toBe(0);
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(grid.scrollTop).toBe(700);
    await tick();
    expect(rail.querySelector('[data-n5-ruler-bubble]')).toBeNull();
  });
});
