<script lang="ts">
  import { AssetVisibility, getAssetStatistics } from '@immich/sdk';
  import { onMount, type Snippet } from 'svelte';
  import { locale } from 'svelte-i18n';
  import { n5t } from '../i18n.ts';
  import { placeTitle, type PhotosPlace } from '../library/photos-place.ts';

  // n5: the top of the photos page: the title and what the library holds (how many are selected, while selecting);
  // on a phone, where upstream's navigation bar is hidden, the page's own buttons sit on the right. On a phone with the
  // new photos page the title says where you are looking, and how many photos are there;
  // filtered, it says so
  interface Props {
    selected: number;
    place?: PhotosPlace;
    filtered?: boolean;
    actions?: Snippet;
    // n5: its context title, smaller (19px), not the phone's large one
    compact?: boolean;
  }

  let { selected, place, filtered = false, actions, compact = false }: Props = $props();

  let stats = $state<{ images: number; videos: number }>();
  onMount(() => {
    void getAssetStatistics({ visibility: AssetVisibility.Timeline })
      .then(({ images, videos }) => {
        if (typeof images === 'number' && typeof videos === 'number') {
          stats = { images, videos };
        }
      })
      .catch(() => {});
  });

  const format = (value: number) => value.toLocaleString($locale ?? undefined);
</script>

<header
  data-n5-photos-header
  class={['flex min-h-11 items-center gap-3', compact ? 'px-4 pt-2 pb-1' : 'px-2 pt-1 pb-2']}
>
  <h1
    class={['shrink-0 tracking-tight tabular-nums', compact ? 'text-[19px] font-bold' : 'text-[28px] font-semibold']}
    data-n5-photos-title
  >
    {place ? placeTitle(place, $locale ?? undefined) : $n5t('n5_wb_photos')}
  </h1>
  {#if selected > 0}
    <span data-n5-photos-stats class="min-w-0 truncate font-mono text-[11.5px] text-n5-muted tabular-nums">
      {$n5t('n5_wb_selected', { count: format(selected) })}
    </span>
  {:else if place || filtered}
    <span data-n5-photos-place class="min-w-0 truncate font-mono text-[11.5px] text-n5-muted tabular-nums">
      {[filtered ? $n5t('n5_wb_filtered') : '', place ? $n5t('n5_wb_day_items', { count: format(place.count) }) : '']
        .filter(Boolean)
        .join(' · ')}
    </span>
  {:else if stats}
    <span
      data-n5-photos-stats
      class="hidden min-w-0 truncate font-mono text-[11.5px] text-n5-muted tabular-nums md:inline"
    >
      {$n5t('n5_wb_photos_stats', { images: format(stats.images), videos: format(stats.videos) })}
    </span>
    <!-- a phone has less room: the photos as a bare number -->
    <span
      data-n5-photos-stats-short
      class="min-w-0 truncate font-mono text-[11px] text-n5-muted tabular-nums md:hidden"
    >
      {$n5t('n5_wb_photos_stats_short', { images: format(stats.images), videos: format(stats.videos) })}
    </span>
  {/if}
  {#if actions}
    <div class="ms-auto flex shrink-0 items-center gap-1">{@render actions()}</div>
  {/if}
</header>
