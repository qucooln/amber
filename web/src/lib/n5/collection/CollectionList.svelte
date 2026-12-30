<script lang="ts">
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { AssetMediaSize } from '@immich/sdk';
  import { n5t } from '../i18n.ts';
  import { formatDuration, type Collection } from './collections.svelte';

  // n5: your collections as cover cards
  type Props = { list: Collection[] };

  const { list }: Props = $props();
</script>

{#if list.length > 0}
  <div
    class="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-3 gap-y-5 p-2 md:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] md:gap-x-5"
  >
    {#each list as collection (collection.id)}
      <a href="/footage/collections/{collection.id}" class="group block min-w-0 rounded-xl outline-offset-4">
        <div class="aspect-square overflow-hidden rounded-xl bg-gray-200 dark:bg-gray-700">
          {#if collection.coverAssetId}
            <img
              src={getAssetMediaUrl({ id: collection.coverAssetId, size: AssetMediaSize.Thumbnail })}
              alt=""
              loading="lazy"
              class="size-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          {/if}
        </div>
        <p class="mt-2 truncate font-medium text-dark">{collection.name}</p>
        <p class="truncate text-xs text-gray-500 dark:text-gray-400">
          {$n5t('n5_collection_stats', {
            footage: collection.footageCount,
            photos: collection.photoCount,
            duration: formatDuration(collection.durationMs),
          })}
        </p>
      </a>
    {/each}
  </div>
{:else}
  <EmptyPlaceholder text={$n5t('n5_collections_empty')} class="mx-auto mt-10" />
{/if}
