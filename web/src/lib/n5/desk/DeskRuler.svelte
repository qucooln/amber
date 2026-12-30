<script lang="ts">
  import type { TimelineMonth } from '#lib/managers/timeline-manager/timeline-month.svelte.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import RulerFace from '#lib/n5/lens/RulerFace.svelte';
  import type { YearBand } from '#lib/n5/lens/year-layout.ts';
  import { itemAt, placeTitle } from '#lib/n5/library/photos-place.ts';
  import { desktopKey } from '#lib/n5/shell/desktop-key.ts';
  import { clamp } from 'lodash-es';
  import { locale } from 'svelte-i18n';
  import { amberOptions } from './amber-options.svelte.ts';

  // The same 24px gutter at all three desktop levels. Read the actual grid extent so the first
  // position always includes the memory strip, even after virtual months have changed height.
  interface Props {
    grid?: HTMLElement;
    years?: YearBand[];
    months?: TimelineMonth[];
  }
  let { grid, years, months }: Props = $props();

  const PAD = 17;
  let rail = $state<HTMLElement>();
  let height = $state(0);
  let max = $state(0);
  let scroll = $state(0);
  let shown = $state(false);
  let drag = $state<{ id: number; origin: number; offset: number; y: number }>();
  let over = false;
  let userUntil = 0;
  let settleUntil = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const length = $derived(height - 2 * PAD);
  const yOf = (top: number) => (max > 0 ? clamp(top / max, 0, 1) * length : 0);
  const knob = $derived(drag?.y ?? yOf(scroll));

  const marks = $derived.by(() => {
    if (!drag) {
      return [];
    }
    const labels: { key: number; label: string; y: number; target: number }[] = [];
    const add = (year: number, boundary: number, target = boundary) => {
      const last = labels.at(-1);
      const y = yOf(boundary);
      if (boundary <= max && (!last || y - last.y >= 19)) {
        labels.push({ key: year, label: String(year), y, target });
      }
    };
    if (years) {
      // A year view snaps to title rows, just like YearRuler on the phone.
      for (const band of years) {
        add(band.year, band.head);
      }
    } else if (months?.length) {
      // As on the phone, mark the start of the calendar year. In a newest-first
      // timeline this is the LOWER edge of January (or the oldest month present).
      const first = months[0].yearMonth;
      const last = months.at(-1)!.yearMonth;
      const ascending = first.year < last.year || (first.year === last.year && first.month < last.month);
      for (const [i, month] of months.entries()) {
        const { year } = month.yearMonth;
        if (ascending) {
          if (year !== months[i - 1]?.yearMonth.year) {
            add(year, month.top, Math.ceil(month.top));
          }
          continue;
        }
        const next = months[i + 1];
        if (next?.yearMonth.year === year) {
          continue;
        }
        if (!next || next.top > max) {
          add(year, max);
          break;
        }
        // The first pixel of the next block already belongs to the previous year.
        add(year, next.top, Math.floor(next.top) - 1);
      }
    }
    return labels;
  });

  const bubble = $derived.by(() => {
    if (!drag) {
      return;
    }
    if (knob === 0 || knob === length) {
      return $n5t(knob === 0 ? 'n5_ruler_top' : 'n5_ruler_bottom');
    }
    if (years) {
      const band = itemAt(years, scroll + 0.5, (b) => b.head);
      return band && placeTitle({ level: 'year', year: band.year, count: band.count }, $locale ?? undefined);
    }
    const month = itemAt(months ?? [], scroll + 0.5, (m) => m.top);
    return month && placeTitle({ level: 'all', ...month.yearMonth, count: month.assetsCount }, $locale ?? undefined);
  });

  const hideLater = (ms = 2800) => {
    clearTimeout(timer);
    if (!drag && !over) {
      timer = setTimeout(() => (shown = false), ms);
    }
  };
  const reveal = () => {
    shown = true;
    hideLater();
  };
  const interact = () => {
    userUntil = performance.now() + 850;
    settleUntil = 0;
    reveal();
  };
  const seek = (y: number) => {
    if (!grid || !drag || length <= 0) {
      return;
    }
    drag.y = y < 5 ? 0 : y >= length - 5 ? length : y;
    // Pointer coordinates are rounded to CSS pixels. Hitting a tick should
    // select its year even when the boundary falls between two pixels.
    const position = drag.y;
    const hit = position > 0 && position < length && marks.find((mark) => Math.abs(mark.y - position) <= 1);
    const top = hit ? hit.target : (drag.y / length) * max;
    const band = years && drag.y > 0 && drag.y < length && itemAt(years, top + 0.5, (b) => b.head);
    grid.scrollTop = band ? band.head : top;
    scroll = grid.scrollTop;
  };
  const finish = (cancel = false) => {
    if (!drag) {
      return;
    }
    const { origin, id, y } = drag;
    drag = undefined;
    if (rail?.hasPointerCapture(id)) {
      rail.releasePointerCapture(id);
    }
    if (cancel && grid) {
      grid.scrollTop = origin;
    } else if (y === length) {
      // Re-pin the end while the final months' measured heights replace their estimates.
      settleUntil = performance.now() + 500;
    }
    over = false;
    hideLater(2100);
  };

  $effect(() => {
    const el = grid;
    if (!el) {
      return;
    }
    const measure = () => {
      height = el.clientHeight;
      max = Math.max(0, el.scrollHeight - el.clientHeight);
      scroll = el.scrollTop;
    };
    const observer = new ResizeObserver(() => {
      measure();
      if (drag) {
        seek(drag.y);
      } else if (performance.now() < settleUntil) {
        el.scrollTop = max;
      }
    });
    measure();
    observer.observe(el);
    if (el.firstElementChild) {
      observer.observe(el.firstElementChild);
    }

    const listeners = new AbortController();
    const { signal } = listeners;
    el.addEventListener(
      'scroll',
      () => {
        scroll = el.scrollTop;
        if (performance.now() < userUntil) {
          reveal();
        }
      },
      { signal },
    );
    el.addEventListener(
      'wheel',
      (event) => {
        if (!event.ctrlKey && event.deltaY) {
          interact();
        }
      },
      { signal, passive: true },
    );
    el.addEventListener('touchmove', interact, { signal, passive: true });
    addEventListener(
      'keydown',
      (event) => {
        if (drag && event.key === 'Escape') {
          event.preventDefault();
          event.stopImmediatePropagation();
          finish(true);
          return;
        }
        if (
          !['Home', 'End', 'PageUp', 'PageDown'].includes(event.key) ||
          !desktopKey(event) ||
          event.ctrlKey ||
          event.altKey ||
          event.metaKey ||
          drag ||
          !el.clientHeight
        ) {
          return;
        }
        const target = event.target;
        if (
          target !== document.body &&
          !(target instanceof Element && (target === el || target.closest('[data-n5-focal]')))
        ) {
          return;
        }
        if (el.closest('[aria-hidden="true"]')) {
          return;
        }
        event.preventDefault();
        interact();
        if (event.key === 'Home' || event.key === 'End') {
          el.scrollTop = event.key === 'Home' ? 0 : max;
          if (event.key === 'End') {
            settleUntil = performance.now() + 500;
          }
        } else {
          el.scrollTop += (event.key === 'PageUp' ? -1 : 1) * height * 0.89;
        }
      },
      { signal, capture: true },
    );
    addEventListener(
      'blur',
      () => {
        finish();
        shown = false;
        over = false;
      },
      { signal },
    );
    return () => {
      observer.disconnect();
      listeners.abort();
      clearTimeout(timer);
    };
  });

  $effect(() => {
    const el = rail;
    if (!el) {
      return;
    }
    const listeners = new AbortController();
    const { signal } = listeners;
    // Listen on the rail itself, before the parent marquee sees this press.
    el.addEventListener(
      'pointerdown',
      (event) => {
        if (!grid || drag || event.button !== 0 || !shown) {
          return;
        }
        event.stopPropagation();
        event.preventDefault();
        clearTimeout(timer);
        settleUntil = 0;
        const y = event.clientY - el.getBoundingClientRect().top;
        const offset = y - knob;
        const onKnob = Math.abs(offset) <= 20;
        drag = { id: event.pointerId, origin: grid.scrollTop, offset: onKnob ? offset : 0, y: knob };
        el.setPointerCapture(event.pointerId);
        if (!onKnob) {
          seek(y);
        }
      },
      { signal },
    );
    el.addEventListener(
      'pointermove',
      (event) => {
        if (drag?.id === event.pointerId) {
          seek(event.clientY - el.getBoundingClientRect().top - drag.offset);
        }
      },
      { signal },
    );
    for (const name of ['pointerup', 'lostpointercapture', 'pointercancel'] as const) {
      el.addEventListener(
        name,
        (event) => {
          if (drag?.id === event.pointerId) {
            finish(name === 'pointercancel');
          }
        },
        { signal },
      );
    }
    el.addEventListener(
      'pointerenter',
      () => {
        over = true;
        clearTimeout(timer);
      },
      { signal },
    );
    el.addEventListener(
      'pointerleave',
      () => {
        over = false;
        hideLater(1300);
      },
      { signal },
    );
    el.addEventListener(
      'wheel',
      (event) => {
        if (grid && !event.ctrlKey && event.deltaY) {
          event.preventDefault();
          if (!drag) {
            interact();
            grid.scrollTop += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
          }
        }
      },
      { signal, passive: false },
    );
    return () => {
      listeners.abort();
      over = false;
      drag = undefined;
    };
  });
</script>

{#if length > 55 && max > 12}
  <div
    bind:this={rail}
    class="desk-ruler"
    class:shown
    class:held={!!drag}
    class:year={!!years}
    class:quiet={amberOptions.reduced}
    style:top={PAD + 'px'}
    style:height={length + 'px'}
    aria-hidden="true"
    data-n5-desk-ruler={years ? 'year' : 'timeline'}
  >
    <RulerFace desk top={0} {length} {marks} {knob} {bubble} {shown} open={!!drag} />
    <i class="handle" style:top={knob + 'px'} data-n5-ruler-handle></i>
  </div>
{/if}

<style>
  .desk-ruler {
    position: absolute;
    right: 0;
    width: 24px;
    z-index: 3;
    pointer-events: none;
    touch-action: none;
    user-select: none;
  }
  .desk-ruler.quiet :global(*) {
    transition: none;
  }
  .desk-ruler.year {
    right: -24px;
  }
  .desk-ruler.shown {
    pointer-events: auto;
  }
  .handle {
    position: absolute;
    right: 0;
    width: 24px;
    height: 40px;
    translate: 0 -50%;
    cursor: grab;
  }
  .desk-ruler.held,
  .held .handle {
    cursor: grabbing;
  }
  :global(.n5-lens-moving) .desk-ruler {
    visibility: hidden;
  }
</style>
