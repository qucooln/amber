<script lang="ts">
  import type { AlbumResponseDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiChevronDown, mdiChevronUp, mdiClose } from '@mdi/js';
  import { onMount } from 'svelte';
  import { t } from 'svelte-i18n';
  import { fade, fly } from 'svelte/transition';
  import { n5t } from '../i18n.ts';
  import { DURATION, EASE, fingerVelocity, iosEasing, reducedMotion } from '../theme/motion.ts';
  import AlbumAside from './AlbumAside.svelte';

  let { album, onClose }: { album: AlbumResponseDto; onClose: () => void } = $props();
  let dialog: HTMLDialogElement;
  let card: HTMLElement;
  let content: HTMLDivElement;
  let expanded = $state(false);
  let offset = $state(0);
  let gesture: { x: number; y: number; start: number } | undefined;
  let moved = false;
  const velocity = fingerVelocity();
  const duration = reducedMotion() ? 0 : DURATION.springBack;

  // The handle always works. The body scrolls normally except on a pull from
  // its top or on the first upward swipe to expand the sheet.
  function begin(x: number, y: number) {
    gesture = { x, y, start: expanded ? 0 : card.offsetHeight - dialog.clientHeight * 0.56 };
    moved = false;
    velocity.reset();
  }

  function follow(x: number, y: number, time: number) {
    if (!gesture) return;
    const dx = x - gesture.x;
    const dy = y - gesture.y;
    if (!moved) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (Math.abs(dx) >= Math.abs(dy) || (expanded && dy < 0)) {
        gesture = undefined;
        return;
      }
      moved = true;
    }
    velocity.add(time, x, y);
    offset = Math.max(-gesture.start, dy);
  }

  function end(time: number, cancel = false) {
    if (!gesture) return;
    gesture = undefined;
    const dy = offset;
    offset = 0;
    if (cancel || !moved) return;
    const speed = velocity.at(time).y;
    if (dy < -48 || (dy < -15 && speed < -0.5)) {
      expanded = true;
    } else if (dy > 58 || (dy > 18 && speed > 0.5)) {
      if (expanded && dy < 180 && speed < 1.2) {
        expanded = false;
        content.scrollTop = 0;
      } else {
        onClose();
      }
    }
  }

  onMount(() => {
    dialog.showModal();
    // Only intercept motion that actually moves this sheet. Horizontal pulls
    // stay available to the year chart, and a tap still follows a stats link.
    /* eslint-disable tscompat/tscompat -- These callbacks run only on browsers that dispatch touch events.
       Desktop Safari uses the pointer-driven handle and close button. */
    const start = (event: TouchEvent) => {
      if (event.touches.length !== 1 || content.scrollTop > 0) {
        end(event.timeStamp, true);
        return;
      }
      const point = event.touches[0];
      begin(point.clientX, point.clientY);
    };
    const move = (event: TouchEvent) => {
      if (event.touches.length !== 1 || !gesture) return;
      const point = event.touches[0];
      follow(point.clientX, point.clientY, event.timeStamp);
      if (moved && event.cancelable) event.preventDefault();
    };
    const release = (event: TouchEvent) => end(event.timeStamp, event.type === 'touchcancel');
    /* eslint-enable tscompat/tscompat */
    content.addEventListener('touchstart', start, { passive: true });
    content.addEventListener('touchmove', move, { passive: false });
    content.addEventListener('touchend', release);
    content.addEventListener('touchcancel', release);
    return () => {
      content.removeEventListener('touchstart', start);
      content.removeEventListener('touchmove', move);
      content.removeEventListener('touchend', release);
      content.removeEventListener('touchcancel', release);
      dialog.close();
    };
  });
</script>

<!-- The native top layer keeps the album timeline inert and restores focus to
     the info button without replacing the timeline or its scroll position. -->
<dialog
  bind:this={dialog}
  data-dialog-content
  data-n5-album-sheet
  aria-label={$n5t('n5_album_info')}
  class="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden overscroll-none border-0 bg-transparent p-0 text-n5-fg backdrop:bg-transparent"
  oncancel={(event) => {
    event.preventDefault();
    onClose();
  }}
>
  <button
    type="button"
    data-n5-album-backdrop
    tabindex="-1"
    class="absolute inset-0 w-full touch-none bg-black/35"
    aria-label={$t('close')}
    onclick={onClose}
    transition:fade|global={{ duration }}
  ></button>
  <section
    bind:this={card}
    data-n5-album-card
    class="absolute inset-x-0 bottom-0 mx-auto flex max-w-xl flex-col overflow-hidden rounded-t-[22px] bg-n5-bg shadow-2xl"
    style:--offset={offset + 'px'}
    style:--duration={duration + 'ms'}
    style:--ease={EASE.ios}
    class:expanded
    class:dragging={offset !== 0}
    transition:fly|global={{ y: '100%', duration, easing: iosEasing }}
  >
    <header class="relative shrink-0 border-b border-n5-line">
      <button
        type="button"
        data-n5-album-handle
        aria-expanded={expanded}
        aria-label={$n5t(expanded ? 'n5_album_collapse' : 'n5_album_expand')}
        class="flex h-14 w-full touch-none flex-col items-center justify-center gap-1.5 select-none"
        onpointerdown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          begin(event.clientX, event.clientY);
        }}
        onpointermove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            follow(event.clientX, event.clientY, event.timeStamp);
        }}
        onpointerup={(event) => {
          if (event.isPrimary) end(event.timeStamp);
        }}
        onpointercancel={(event) => end(event.timeStamp, true)}
        onclick={(event) => {
          if (!moved || event.detail === 0) {
            expanded = !expanded;
            if (!expanded) content.scrollTop = 0;
          }
        }}
      >
        <span class="h-1 w-9 rounded-full bg-n5-fg/25"></span>
        <span class="flex items-center gap-1 text-[15px] font-semibold">
          {$n5t('n5_album_info')}
          <Icon icon={expanded ? mdiChevronDown : mdiChevronUp} size="16" class="text-n5-muted" aria-hidden />
        </span>
      </button>
      <button
        type="button"
        class="absolute inset-e-2 top-1.5 grid size-11 place-items-center text-n5-muted"
        aria-label={$t('close')}
        data-n5-album-close
        onclick={onClose}
      >
        <span class="grid size-7 place-items-center rounded-full bg-n5-surface-2">
          <Icon icon={mdiClose} size="18" aria-hidden />
        </span>
      </button>
    </header>
    <div bind:this={content} class="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-2" data-n5-album-scroll>
      <AlbumAside {album} sheet />
    </div>
  </section>
</dialog>

<style>
  section {
    --full: min(92dvh, calc(100dvh - env(safe-area-inset-top) - 12px));
    --rest: calc(var(--full) - 56dvh);
    height: var(--full);
    translate: 0 calc(var(--rest) + var(--offset));
    transition: translate var(--duration) var(--ease);
  }
  section.expanded {
    --rest: 0px;
  }
  section.dragging {
    transition: none;
  }
  [data-n5-album-scroll] {
    padding-bottom: calc(var(--rest) + env(safe-area-inset-bottom));
  }
</style>
