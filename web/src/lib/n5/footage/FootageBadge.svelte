<script lang="ts">
  import { n5t } from '../i18n.ts';
  import BadgeChips from '../library/BadgeChips.svelte';
  import { badgeLift, badgeSegments } from '../library/library-badges.svelte.ts';
  import type { FootageItem } from './footage-filter.ts';

  // n5: the badge of a clip in the footage pages and the filter results: the same as the photo library's
  interface Props {
    item: FootageItem | undefined;
    // upstream's icons at the bottom left (the heart of a favorite)
    icons?: number;
  }

  let { item, icons = 0 }: Props = $props();

  const segments = $derived(
    item
      ? badgeSegments($n5t, {
          device: item.camera ?? undefined,
          video: { width: item.width, height: item.height, fps: item.fps, color: item.color },
        })
      : undefined,
  );
  const title = $derived(
    segments
      ? [segments.device, segments.spec, ...segments.chips.map(({ label }) => label)].filter(Boolean).join(' · ')
      : '',
  );
</script>

{#if segments && (segments.device || segments.spec || segments.chips.length > 0)}
  <span data-n5-footage-badge class="contents">
    <BadgeChips {segments} {title} position={badgeLift(icons)} />
  </span>
{/if}
