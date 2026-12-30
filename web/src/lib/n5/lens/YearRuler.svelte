<script lang="ts">
  import { clamp } from 'lodash-es';
  import { locale } from 'svelte-i18n';
  import { itemAt } from '../library/photos-place.ts';
  import RulerFace from './RulerFace.svelte';
  import type { LensInset, YearBand } from './year-layout.ts';

  // n5: the year level's own ruler, on a phone, as the timeline's (RulerFace.svelte): the
  // years down the right edge with where you are: its pill in sight while you scroll them (and a moment after), the
  // track and the years only while the pill is held and dragged from year to year (the year under it comes to the top).
  interface Props {
    grid?: HTMLElement;
    bands: YearBand[];
    inset: LensInset;
  }

  let { grid, bands, inset }: Props = $props();

  const PAD = 8;
  // the years' numbers no closer than this
  const LABEL_GAP = 14;
  const HIDE_MS = 3000;
  // scrolling lights it up only this long after a finger or a wheel on the years (not the levels' own scrolling)
  const USER_MS = 3000;

  let rail = $state<HTMLElement>();
  // the pill held: the finger's distance from its middle (it moves by as much as the finger, no jump)
  let grabOffset = 0;
  let live = $state(false);
  let dragging = $state(false);
  let scrollTop = $state(0);
  let maxScroll = $state(0);
  let viewHeight = $state(0);
  let timer: ReturnType<typeof setTimeout> | undefined;

  const length = $derived(Math.max(0, viewHeight - inset.top - inset.bottom - 2 * PAD));
  // the scrolling that brings a year's title to the top
  const scrollOf = (band: YearBand) => clamp(band.head - inset.top, 0, Math.max(0, maxScroll));
  const yOf = (scroll: number) => (maxScroll > 0 ? (clamp(scroll, 0, maxScroll) / maxScroll) * length : 0);
  const marks = $derived.by(() => {
    const shown: { year: number; y: number }[] = [];
    for (const band of bands) {
      const y = yOf(scrollOf(band));
      if (shown.length === 0 || y - shown.at(-1)!.y >= LABEL_GAP) {
        shown.push({ year: band.year, y });
      }
    }
    return shown;
  });
  const current = $derived(itemAt(bands, scrollTop + inset.top, (band) => band.head));
  // only worth it when the years run well past the screen
  const tall = $derived(maxScroll > viewHeight * 0.6);
  const yearName = $derived(new Intl.DateTimeFormat($locale ?? undefined, { year: 'numeric', timeZone: 'UTC' }));

  const hideLater = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!dragging) {
        live = false;
      }
    }, HIDE_MS);
  };

  $effect(() => {
    const element = grid;
    if (!element) {
      return;
    }
    let userAt = -Infinity;
    const update = () => {
      scrollTop = element.scrollTop;
      maxScroll = element.scrollHeight - element.clientHeight;
      viewHeight = element.clientHeight;
    };
    const onScroll = () => {
      update();
      if (performance.now() - userAt < USER_MS || dragging) {
        live = true;
        hideLater();
      }
    };
    const onUser = () => (userAt = performance.now());
    update();
    element.addEventListener('scroll', onScroll, { passive: true });
    element.addEventListener('touchstart', onUser, { passive: true });
    element.addEventListener('wheel', onUser, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    if (element.firstElementChild) {
      observer.observe(element.firstElementChild);
    }
    return () => {
      element.removeEventListener('scroll', onScroll);
      element.removeEventListener('touchstart', onUser);
      element.removeEventListener('wheel', onUser);
      observer.disconnect();
      clearTimeout(timer);
    };
  });

  // the year at the finger's place on the ruler comes to the top
  const pick = (clientY: number) => {
    if (!rail || !grid || length <= 0) {
      return;
    }
    const y = clamp(clientY - rail.getBoundingClientRect().top, 0, length);
    // at its foot, the end (the last years can come no higher than the screen's foot lets them)
    if (y >= length - 6) {
      grid.scrollTop = maxScroll;
      return;
    }
    const band = itemAt(bands, (y / length) * maxScroll + inset.top, (b) => b.head);
    if (band) {
      grid.scrollTop = scrollOf(band);
    }
  };
  const onDown = (event: PointerEvent) => {
    event.stopPropagation();
    rail?.setPointerCapture(event.pointerId);
    dragging = true;
    live = true;
    clearTimeout(timer);
    const handle = event.target instanceof HTMLElement && event.target.dataset.n5YearRulerHandle !== undefined;
    if (handle && event.target instanceof HTMLElement) {
      const box = event.target.getBoundingClientRect();
      grabOffset = event.clientY - (box.top + box.height / 2);
      return;
    }
    grabOffset = 0;
    pick(event.clientY);
  };
  const onMove = (event: PointerEvent) => {
    if (dragging) {
      pick(event.clientY - grabOffset);
    }
  };
  const onUp = () => {
    if (dragging) {
      dragging = false;
      hideLater();
    }
  };
</script>

{#if tall && bands.length > 1}
  <div
    bind:this={rail}
    class="n5-year-ruler"
    class:shown={live || dragging}
    class:held={dragging}
    style:top={inset.top + PAD + 'px'}
    style:height={length + 'px'}
    onpointerdown={onDown}
    onpointermove={onMove}
    onpointerup={onUp}
    onpointercancel={onUp}
    aria-hidden="true"
    data-n5-year-ruler
  >
    <RulerFace
      top={0}
      {length}
      marks={marks.map(({ year, y }) => ({ key: year, label: String(year), y }))}
      knob={yOf(scrollTop)}
      bubble={dragging && current ? yearName.format(new Date(Date.UTC(current.year, 6, 1))) : undefined}
      shown={live || dragging}
      open={dragging}
    />
    <!-- the pill, a finger's room around it -->
    <i class="handle" style:top={yOf(scrollTop) + 'px'} data-n5-year-ruler-handle></i>
  </div>
{/if}

<style>
  .n5-year-ruler {
    position: absolute;
    right: 0;
    width: 44px;
    z-index: 3;
    pointer-events: none;
    touch-action: none;
  }
  /* held: the whole track follows the finger */
  .n5-year-ruler.held {
    pointer-events: auto;
  }
  /* the pill is taken only while it is in sight */
  .handle {
    position: absolute;
    right: 0;
    width: 44px;
    height: 48px;
    translate: 0 -50%;
    pointer-events: none;
  }
  .n5-year-ruler.shown .handle {
    pointer-events: auto;
  }
</style>
