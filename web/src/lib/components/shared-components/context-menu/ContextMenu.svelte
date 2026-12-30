<script lang="ts">
  import { clickOutside } from '#lib/actions/click-outside.ts';
  import { languageManager } from '#lib/managers/language-manager.svelte.ts';
  import { roomBottom } from '#lib/n5/shell/bottom-bars.ts';
  import { EASE, reducedMotion } from '#lib/n5/theme/motion.ts';
  import { photoTools } from '#lib/n5/theme/photo-icons.ts';
  import { getContext, type Snippet } from 'svelte';

  interface Props {
    isVisible?: boolean;
    direction?: 'left' | 'right';
    x?: number;
    y?: number;
    id?: string | undefined;
    ariaLabel?: string | undefined;
    ariaLabelledBy?: string | undefined;
    ariaActiveDescendant?: string | undefined;
    menuScrollView?: HTMLDivElement | undefined;
    menuElement?: HTMLUListElement | undefined;
    onClose?: (() => void) | undefined;
    children?: Snippet;
  }

  let {
    isVisible = false,
    direction = 'right',
    x = 0,
    y = 0,
    id = undefined,
    ariaLabel = undefined,
    ariaLabelledBy = undefined,
    ariaActiveDescendant = undefined,
    menuScrollView = $bindable(),
    menuElement = $bindable(),
    onClose = undefined,
    children,
  }: Props = $props();

  const photo = getContext<boolean>(photoTools);
  const swap = (direction: string) => (direction === 'left' ? 'right' : 'left');

  const layoutDirection = $derived(languageManager.rtl ? swap(direction) : direction);
  const position = $derived.by(() => {
    if (!menuScrollView || !menuElement) {
      return { left: 0, top: 0 };
    }

    const rect = menuScrollView.getBoundingClientRect();
    const directionWidth = layoutDirection === 'left' ? rect.width : 0;

    const margin = 8;

    const left = Math.max(margin, Math.min(windowInnerWidth - rect.width - margin, x - directionWidth));
    // n5: the bars docked at the bottom (tab bar, selection panel, the viewer's actions) are drawn over everything: a
    // menu ends above them (moving up when it does not fit below)
    const bottom = Math.min(windowInnerHeight, roomBottom());
    // Leave the desktop viewer controls reachable above a long menu.
    const underTools = photo && menuElement.closest('[data-n5-viewer-bar]') && windowInnerWidth >= 768;
    const top = underTools
      ? Math.max(margin, y)
      : Math.max(margin, Math.min(bottom - margin - menuElement.clientHeight, y));
    const maxHeight = bottom - top - margin;

    const needScrollBar = menuElement.clientHeight > maxHeight;

    return { left, top, maxHeight, needScrollBar };
  });

  let windowInnerHeight: number = $state(0);
  let windowInnerWidth: number = $state(0);
  // n5 (motion B): a menu grows out of its button, a little bigger and clearer (upstream: it unrolled, its height
  // growing); with «reduce motion» it unrolls as before
  $effect(() => {
    if (!isVisible || !menuScrollView || reducedMotion()) {
      return;
    }
    menuScrollView.animate(
      [
        { opacity: 0, transform: 'scale(0.94)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 200, easing: EASE.out },
    );
  });
</script>

<svelte:window bind:innerWidth={windowInnerWidth} bind:innerHeight={windowInnerHeight} />

<div
  bind:this={menuScrollView}
  data-n5-photo-menu={photo || undefined}
  class={[
    // n5: themed like the app's own menus (upstream: light gray in dark mode too)
    'fixed z-70 w-max max-w-75 min-w-50 immich-scrollbar rounded-lg border border-gray-200 bg-light shadow-lg duration-250 ease-in-out dark:border-gray-700',
    position.needScrollBar ? 'overflow-auto' : 'overflow-hidden',
    // n5: closed, not even its border (0px high it drew a 2px line with a shadow at the top left of a page)
    !isVisible && 'invisible',
  ]}
  style:left="{position.left}px"
  style:top="{position.top}px"
  style:max-height={isVisible ? `${position.maxHeight}px` : '0px'}
  style:transition-property={reducedMotion() ? 'max-height' : 'none'}
  style:transform-origin={layoutDirection === 'left' ? 'top right' : 'top left'}
  style:scrollbar-color="rgba(85, 86, 87, 0.408) transparent"
  {@attach clickOutside({ onOutclick: onClose })}
  tabindex="-1"
>
  <ul
    {id}
    aria-activedescendant={ariaActiveDescendant ?? ''}
    aria-label={ariaLabel}
    aria-labelledby={ariaLabelledBy}
    bind:this={menuElement}
    class="flex flex-col outline-none"
    role="menu"
    tabindex="-1"
  >
    {@render children?.()}
  </ul>
</div>
