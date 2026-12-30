import { render } from 'vitest-browser-svelte';
import FeaturedMemory from './FeaturedMemory.svelte';

const memory = {
  title: '1 year ago',
  href: '/memories/m1?id=a1',
  src: '/api/assets/a1/thumbnail',
  date: '2014-11-30',
  images: 20,
  videos: 4,
  place: '云杉湖畔',
};

describe('FeaturedMemory', () => {
  it('shows one memory: when, where, how many, and a way to play it', async () => {
    await render(FeaturedMemory, { memory });

    expect(document.querySelector('[data-n5-featured-kicker]')!.textContent).toBe('Memories · 1 year ago');
    expect(document.querySelector('h2')!.textContent).toBe('云杉湖畔');
    expect(document.querySelector('[data-n5-featured-count]')!.textContent).toBe('20 photos · 4 videos');
    const play = document.querySelector<HTMLAnchorElement>('a[data-n5-featured-play]')!;
    expect(play.textContent!.trim()).toBe('Play memory');
    expect(play.getAttribute('href')).toBe('/memories/m1?id=a1');
    expect(document.querySelector('img')!.getAttribute('src')).toBe('/api/assets/a1/thumbnail');
  });

  it('uses the date when no photo of the memory has a place', async () => {
    await render(FeaturedMemory, { memory: { ...memory, place: null } });

    expect(document.querySelector('h2')!.textContent).toBe('2014.11.30');
  });

  it('appears once the memories have loaded', async () => {
    const { rerender } = await render(FeaturedMemory, { memory: undefined });
    expect(document.querySelector('[data-n5-featured]')).toBeNull();

    await rerender({ memory });

    expect(document.querySelector('h2')?.textContent).toBe('云杉湖畔');
  });

  it('shows nothing without a memory', async () => {
    await render(FeaturedMemory, { memory: undefined });

    expect(document.querySelector('[data-n5-featured]')).toBeNull();
  });
});
