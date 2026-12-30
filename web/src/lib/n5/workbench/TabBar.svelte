<script lang="ts">
  import { portal } from '#lib/elements/Portal.svelte';
  import { Icon } from '@immich/ui';
  import { mdiCardMultiple, mdiCardMultipleOutline } from '@mdi/js';
  import { page } from '$app/state';
  import { n5t } from '../i18n.ts';
  import Aperture from '../lens/Aperture.svelte';
  import {
    LEVELS,
    apertureOf,
    closeLevels,
    holdLevels,
    lensBar,
    openLevels,
    pickLevel,
  } from '../lens/lens-bar.svelte.ts';
  import { lastTabUrl } from '../shell/kept-tabs.svelte.ts';
  import { TABS, navEntry } from '../shell/nav-model.ts';
  import { scrollPageToTop } from '../shell/status-bar-top.ts';
  import { iosEasing, reducedMotion } from '../theme/motion.ts';

  // n5: the phone's navigation: two tabs, the photos and the collections, in a glass capsule
  // floating at the bottom left of every page of the user area, except full-screen tasks (an open photo, a memory,
  // the search) and selection, where the action bar takes the bottom. The photos' icon is an aperture whose blades
  // close as they zoom out. The photos tapped again while they show (the new photos page): the capsule shrinks to the
  // aperture and makes room for the zoom levels, «rings · year · month · all» (lens-bar.svelte.ts)
  interface Props {
    // while selecting (the action bar takes the bottom) or viewing an asset
    hidden: boolean;
    // hidden for the selection's action bar: it sinks (and rises back), else it fades
    sink?: boolean;
  }

  let { hidden, sink = false }: Props = $props();

  // n5 (motion B): how it went (and comes back): sinking under the selection's action bar, else fading
  let sank = false;
  $effect.pre(() => {
    if (hidden) {
      sank = sink;
    }
  });
  const leave = (_: Element) =>
    sank && !reducedMotion()
      ? { duration: 250, easing: iosEasing, css: (t: number) => `transform: translateY(${(1 - t) * 100}%)` }
      : { duration: 150, css: (t: number) => `opacity: ${t}` };

  const entry = $derived(navEntry(page.url.pathname, page.url.search));
  const shown = $derived(!hidden && entry !== undefined && entry.level !== 'task');
  const onPhotos = $derived(entry?.tab === 'photos' && entry.level === 'root');
  const levels = $derived(onPhotos && lensBar.goTo !== undefined);
  const open = $derived(levels && lensBar.open);

  // the levels go when the bar does, or the photos page does
  $effect(() => {
    if (!shown || !levels) {
      closeLevels();
    }
  });

  // a tab tapped while it shows: the photos call up their levels (the new photos page), the others go back to the top
  const onTabClick = (event: MouseEvent, tab: string, current: boolean) => {
    if (!current || entry?.level !== 'root') {
      return;
    }
    if (tab === 'photos' && levels) {
      event.preventDefault();
      if (open) {
        closeLevels();
      } else {
        openLevels();
      }
      return;
    }
    if (scrollPageToTop()) {
      event.preventDefault();
    }
  };

  // the levels: a tap picks one; a finger dragged along them moves the pick with it, picked where it lets go
  let strip = $state<HTMLElement>();
  let dragged = $state<number | undefined>();
  const indexAt = (x: number) => {
    const rect = strip!.getBoundingClientRect();
    const cell = (rect.width - 8) / LEVELS.length;
    return Math.max(0, Math.min(LEVELS.length - 1, Math.floor((x - rect.left - 4) / cell)));
  };
  const onDown = (event: PointerEvent) => {
    holdLevels();
    strip!.setPointerCapture(event.pointerId);
    dragged = indexAt(event.clientX);
  };
  const onMove = (event: PointerEvent) => {
    if (dragged !== undefined) {
      dragged = indexAt(event.clientX);
    }
  };
  const onUp = (event: PointerEvent) => {
    if (dragged === undefined) {
      return;
    }
    const index = event.type === 'pointerup' ? indexAt(event.clientX) : undefined;
    dragged = undefined;
    if (index === undefined) {
      openLevels();
      return;
    }
    void pickLevel(LEVELS[index]);
  };
  const onKey = (event: KeyboardEvent, index: number) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      void pickLevel(LEVELS[index]);
    }
  };
  const selected = $derived(dragged ?? LEVELS.indexOf(lensBar.level));
</script>

{#if shown}
  <!-- n5 (motion B): it sinks under the selection's action bar and fades under the viewer, and comes back so -->
  <nav {@attach portal()} transition:leave data-n5-tabbar class={['n5-tabbar md:hidden', open && 'n5-levels-open']}>
    <div class="n5-cap n5-glass" data-n5-tabs>
      {#each TABS as { tab, href, title } (tab)}
        {const current = $derived(entry?.tab === tab)}
        <!-- n5: back to where the tab was (its filter, as an app's tab keeps its place: kept-tabs.svelte.ts) -->
        <a
          href={lastTabUrl[tab] ?? href}
          aria-current={current ? 'page' : undefined}
          aria-label={tab === 'photos' && open ? $n5t('n5_tab_expand') : undefined}
          data-n5-tab={tab}
          onclick={(event) => onTabClick(event, tab, current)}
          class={['n5-tab', current && 'n5-current']}
        >
          {#if tab === 'photos'}
            <span class="n5-ap">
              <Aperture
                f={lensBar.f ?? apertureOf(lensBar.level)}
                live={lensBar.f !== undefined}
                size={open ? 36 : 23}
              />
            </span>
          {:else}
            <Icon icon={current ? mdiCardMultiple : mdiCardMultipleOutline} size="23" aria-hidden />
          {/if}
          <span class="n5-label">{$n5t(title)}</span>
        </a>
      {/each}
    </div>
    {#if levels}
      <div
        bind:this={strip}
        class="n5-levels n5-glass"
        role="group"
        aria-label={$n5t('n5_lens_levels')}
        aria-hidden={!open}
        data-n5-lens-levels
        onpointerdown={onDown}
        onpointermove={onMove}
        onpointerup={onUp}
        onpointercancel={onUp}
      >
        <i class={['n5-pick', dragged !== undefined && 'n5-dragging']} style:--n5-pick={selected}></i>
        {#each LEVELS as value, index (value)}
          <button
            type="button"
            tabindex={open ? 0 : -1}
            class={['n5-level', index === selected && 'n5-on']}
            aria-pressed={lensBar.level === value}
            data-n5-level={value}
            onkeydown={(event) => onKey(event, index)}
          >
            {$n5t(`n5_lens_${value}`)}
          </button>
        {/each}
      </div>
    {/if}
  </nav>
{/if}

<style>
  /* the strip along the bottom the bar floats in (nothing of it takes a tap but the bar) */
  .n5-tabbar {
    position: fixed;
    inset-inline: 0;
    bottom: 0;
    z-index: 30;
    height: calc(env(safe-area-inset-bottom) + 78px);
    pointer-events: none;
  }
  /* glass you see the photos through, held up by a blur and a rim of light, no grey of its own */
  .n5-glass {
    background: rgb(22 22 24 / 0.34);
    -webkit-backdrop-filter: blur(14px) saturate(1.9) brightness(1.06);
    backdrop-filter: blur(14px) saturate(1.9) brightness(1.06);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.16),
      inset 0 0 0 0.5px rgb(255 255 255 / 0.14),
      0 6px 18px rgb(0 0 0 / 0.28);
  }
  :global(.light) .n5-glass {
    background: rgb(255 255 255 / 0.46);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.8),
      inset 0 0 0 0.5px rgb(0 0 0 / 0.06),
      0 6px 18px rgb(0 0 0 / 0.12);
  }
  .n5-cap {
    position: absolute;
    left: 16px;
    bottom: calc(env(safe-area-inset-bottom) + 10px);
    height: 58px;
    width: 162px;
    border-radius: 29px;
    padding: 4px;
    display: flex;
    align-items: center;
    gap: 2px;
    overflow: hidden;
    pointer-events: auto;
    transition: width 0.36s cubic-bezier(0.32, 1.25, 0.42, 1);
  }
  .n5-tab {
    flex: none;
    width: 76px;
    height: 50px;
    border-radius: 25px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    font-size: 10.5px;
    font-weight: 600;
    line-height: 1.2;
    color: var(--n5-muted);
    transition:
      width 0.36s cubic-bezier(0.32, 1.25, 0.42, 1),
      background-color 0.2s,
      opacity 0.2s;
  }
  .n5-tab.n5-current {
    color: var(--n5-fg);
    background: rgb(from var(--n5-fg) r g b / 0.1);
  }
  .n5-tab.n5-current :global(svg) {
    color: var(--n5-accent);
  }
  /* the aperture keeps its blades in the text color and its hole in the accent */
  .n5-tab .n5-ap {
    color: var(--n5-fg);
    display: flex;
  }
  .n5-tab .n5-ap :global(svg) {
    color: var(--n5-fg);
    transition:
      width 0.36s cubic-bezier(0.32, 1.25, 0.42, 1),
      height 0.36s cubic-bezier(0.32, 1.25, 0.42, 1);
  }
  .n5-label {
    transition: opacity 0.16s;
  }
  .n5-levels-open .n5-cap {
    width: 58px;
  }
  .n5-levels-open .n5-tab[data-n5-tab='photos'] {
    width: 50px;
    background: none;
  }
  .n5-levels-open .n5-tab[data-n5-tab='photos'] .n5-label {
    opacity: 0;
    font-size: 0;
  }
  .n5-levels-open .n5-tab[data-n5-tab='library'] {
    opacity: 0;
    pointer-events: none;
  }
  .n5-levels {
    position: absolute;
    left: 82px;
    right: 16px;
    bottom: calc(env(safe-area-inset-bottom) + 10px);
    height: 58px;
    border-radius: 29px;
    padding: 4px;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    touch-action: none;
    pointer-events: auto;
    transition:
      opacity 0.2s ease-out,
      transform 0.36s cubic-bezier(0.32, 1.25, 0.42, 1);
  }
  .n5-tabbar:not(.n5-levels-open) .n5-levels {
    opacity: 0;
    transform: translateX(28px) scale(0.94);
    pointer-events: none;
  }
  .n5-level {
    position: relative;
    z-index: 1;
    height: 50px;
    border-radius: 25px;
    font-size: 15px;
    font-weight: 600;
    color: var(--n5-muted);
    transition: color 0.16s;
  }
  .n5-level.n5-on {
    color: var(--n5-fg);
  }
  .n5-pick {
    position: absolute;
    left: 4px;
    top: 4px;
    height: 50px;
    width: calc((100% - 8px) / 4);
    border-radius: 25px;
    background: rgb(from var(--n5-fg) r g b / 0.13);
    box-shadow: inset 0 0 0 0.5px rgb(from var(--n5-fg) r g b / 0.1);
    transform: translateX(calc(100% * var(--n5-pick)));
    transition: transform 0.32s cubic-bezier(0.32, 1.2, 0.42, 1);
    pointer-events: none;
  }
  .n5-pick.n5-dragging {
    background: rgb(from var(--n5-fg) r g b / 0.18);
    transition-duration: 0.16s;
  }
  :global(.light) .n5-pick {
    background: rgb(255 255 255 / 0.82);
    box-shadow:
      inset 0 0 0 0.5px rgb(0 0 0 / 0.06),
      0 2px 8px rgb(0 0 0 / 0.1);
  }
  @media (prefers-reduced-motion: reduce) {
    .n5-cap,
    .n5-tab,
    .n5-levels,
    .n5-pick {
      transition-duration: 0.01s;
    }
  }
</style>
