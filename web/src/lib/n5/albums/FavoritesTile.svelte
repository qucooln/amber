<script lang="ts">
  import { Route } from '#lib/route.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { AssetOrder, getAssetStatistics, searchAssets } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiHeart } from '@mdi/js';
  import { onMount } from 'svelte';
  import { locale } from 'svelte-i18n';
  import { n5t } from '../i18n.ts';

  // n5: favorites, pinned on top of the albums tab by default: the newest favorite as the cover, a heart on it
  let cover = $state<string>();
  let count = $state<number>();

  onMount(() => {
    void searchAssets({ metadataSearchDto: { isFavorite: true, size: 1, order: AssetOrder.Desc } })
      .then(({ assets }) => (cover = assets.items[0]?.id))
      .catch(() => {});
    void getAssetStatistics({ isFavorite: true })
      .then(({ total }) => (count = total))
      .catch(() => {});
  });
</script>

<a href={Route.favorites()} class="group block min-w-0" data-n5-favorites-tile>
  <span
    class="relative block aspect-square overflow-hidden rounded-[14px] bg-n5-surface transition group-hover:brightness-90"
  >
    {#if cover}
      <img src={getAssetMediaUrl({ id: cover })} alt="" class="absolute inset-0 size-full object-cover" />
    {/if}
    <span
      class="absolute bottom-2 left-2 grid size-7 place-items-center rounded-full bg-black/35 text-white backdrop-blur-[10px]"
      data-n5-favorites-heart
    >
      <Icon icon={mdiHeart} size="16" aria-hidden />
    </span>
  </span>
  <span class="mt-1.5 block truncate text-[14.5px] font-[650] text-n5-fg">{$n5t('n5_nav_favorites')}</span>
  <span class="block h-[17px] truncate text-[12px] text-n5-muted tabular-nums">
    {#if count !== undefined}{$n5t('n5_items', { count: count.toLocaleString($locale ?? undefined) })}{/if}
  </span>
</a>
