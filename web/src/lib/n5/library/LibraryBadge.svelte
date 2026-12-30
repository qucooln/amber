<script lang="ts">
  import { n5t } from '../i18n.ts';
  import BadgeChips from './BadgeChips.svelte';
  import {
    badgeLabel,
    badgeLift,
    badgeSegments,
    libraryBadges,
    requestBadge,
    showLibraryBadges,
  } from './library-badges.svelte.ts';

  // n5: the camera (and RAW, video size and frame rate, log / HDR) at the bottom left of a thumbnail in the photo library
  interface Props {
    assetId: string;
    // how many of upstream's icons are at the bottom left (the heart of a favorite, the box of an archived one):
    // the badge goes above them
    icons?: number;
  }

  let { assetId, icons = 0 }: Props = $props();

  $effect(() => {
    if ($showLibraryBadges) {
      requestBadge(assetId);
    }
  });

  const badge = $derived($showLibraryBadges ? libraryBadges.get(assetId) : undefined);
</script>

{#if badge}
  <BadgeChips segments={badgeSegments($n5t, badge)} title={badgeLabel($n5t, badge)} position={badgeLift(icons)} />
{/if}
