<script lang="ts">
  import type { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import type { TimelineAsset } from '#lib/managers/timeline-manager/types.ts';
  import LiveBadge from '#lib/n5/viewer/LiveBadge.svelte';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { navigate } from '#lib/utils/navigation.ts';
  import { AssetMediaSize } from '@immich/sdk';
  import { viewerMotion } from './viewer-motion.svelte.ts';

  // n5: under the photo open on a computer, the photos around it in the
  // grid it was opened from (a dozen each way, as the timeline has them); a click goes to that one
  interface Props {
    timelineManager: TimelineManager;
    currentId: string;
    livePhoto: boolean;
  }

  let { timelineManager, currentId, livePhoto }: Props = $props();

  const AROUND = 12;
  let around = $state<{ before: TimelineAsset[]; after: TimelineAsset[] }>({ before: [], after: [] });

  $effect(() => {
    // Keep the adjacent 24 lookups and thumbnail paints outside the opening.
    if (viewerMotion.desktopOpening) {
      return;
    }
    const id = currentId;
    // Removal updates the timeline before the router selects the next photo.
    // An id-only lookup would fetch the already deleted photo from the server.
    // This also waits for the timeline month to load on a direct link.
    if (!timelineManager.getTimelineMonthByAssetId(id)) {
      return;
    }
    let live = true;
    void (async () => {
      const before: TimelineAsset[] = [];
      const after: TimelineAsset[] = [];
      let cursor: { id: string } = { id };
      for (let index = 0; index < AROUND; index++) {
        const later = await timelineManager.getLaterAsset(cursor);
        if (!live) {
          return;
        }
        if (!later) {
          break;
        }
        before.unshift(later);
        cursor = later;
      }
      cursor = { id };
      for (let index = 0; index < AROUND; index++) {
        const earlier = await timelineManager.getEarlierAsset(cursor);
        if (!live) {
          return;
        }
        if (!earlier) {
          break;
        }
        after.push(earlier);
        cursor = earlier;
      }
      if (live) {
        around = { before, after };
      }
    })().catch(() => {});
    return () => {
      live = false;
    };
  });

  const go = (id: string) => void navigate({ targetRoute: 'current', assetId: id });
</script>

<div class="flex h-full items-center justify-center gap-[3px] overflow-hidden px-4" data-n5-filmstrip>
  {#each around.before as asset (asset.id)}
    {@render cell(asset, false)}
  {/each}
  <span
    class="relative size-[52px] shrink-0 scale-105 overflow-hidden rounded-[5px] shadow-[0_0_0_2px_var(--n5-accent)]"
  >
    <img
      src={getAssetMediaUrl({ id: currentId, size: AssetMediaSize.Thumbnail })}
      alt=""
      class="size-full object-cover"
    />
    {#if livePhoto}<span class="absolute inset-e-0.5 top-0.5 flex"><LiveBadge compact /></span>{/if}
  </span>
  {#each around.after as asset (asset.id)}
    {@render cell(asset, false)}
  {/each}
</div>

{#snippet cell(asset: TimelineAsset, current: boolean)}
  <button
    type="button"
    class={[
      'relative size-[52px] shrink-0 overflow-hidden rounded-[5px] transition-opacity',
      current ? 'opacity-100' : 'opacity-45 hover:opacity-85',
    ]}
    onclick={() => go(asset.id)}
    data-n5-filmstrip-cell={asset.id}
  >
    <img
      src={getAssetMediaUrl({ id: asset.id, size: AssetMediaSize.Thumbnail, cacheKey: asset.thumbhash })}
      alt=""
      class="size-full object-cover"
      loading="lazy"
    />
    {#if asset.livePhotoVideoId}<span class="absolute inset-e-0.5 top-0.5 flex"><LiveBadge compact /></span>{/if}
  </button>
{/snippet}
