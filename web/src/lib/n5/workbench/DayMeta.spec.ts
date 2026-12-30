import { render } from 'vitest-browser-svelte';
import DayMeta from './DayMeta.svelte';

const at = (city: string | null) => ({ city });

describe('DayMeta', () => {
  it('names the places of the day, the most photographed first, and counts the day', async () => {
    const cities = ['镜湖', '青岚', '青岚', null, '白屿', '白屿', '青岚'];
    await render(DayMeta, { assets: cities.map((city) => at(city)) });

    expect(document.querySelector('[data-n5-day-places]')!.textContent).toBe('青岚 · 白屿');
    expect(document.querySelector('[data-n5-day-count]')!.textContent).toBe('7 items');
  });

  it('leaves the place out when no photo of the day has one', async () => {
    await render(DayMeta, { assets: [at(null), at(null)] });

    expect(document.querySelector('[data-n5-day-places]')).toBeNull();
    expect(document.querySelector('[data-n5-day-count]')!.textContent).toBe('2 items');
  });
});
