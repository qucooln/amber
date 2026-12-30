<script lang="ts">
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { AssetMediaSize, type AssetResponseDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiChevronRight } from '@mdi/js';
  import { locale } from 'svelte-i18n';
  import { loadFootageSpaces } from '../footage-spaces.svelte.ts';
  import { n5t } from '../i18n.ts';
  import { getFootageAssets, searchFootage } from './footage-data.ts';

  interface Props {
    // the words searched for (content or file name); nothing for searches by person, place, ...
    query: string | undefined;
  }

  let { query }: Props = $props();

  const LIMIT = 12;

  let assets = $state.raw<AssetResponseDto[]>([]);
  const text = $derived(query?.trim() ?? '');

  $effect(() => {
    const searching = text;
    const language = $locale ?? undefined;
    assets = [];
    if (!searching) {
      return;
    }
    let cancelled = false;
    const load = async () => {
      const spaces = await loadFootageSpaces();
      if (spaces.length === 0) {
        return [];
      }
      const ids = await searchFootage(searching, { limit: LIMIT, language });
      return ids.length > 0 ? getFootageAssets(ids) : [];
    };
    void load()
      .catch(() => [] as AssetResponseDto[])
      .then((found) => {
        if (!cancelled) {
          assets = found;
        }
      });
    return () => {
      cancelled = true;
    };
  });

  // the footage page shows them all, with badges and filters
  const allHref = $derived(`/footage?q=${encodeURIComponent(text)}`);
</script>

{#if assets.length > 0}
  <section data-n5-footage-search class="mx-4 mt-4">
    <div class="mb-2 flex items-center justify-between">
      <h2 class="text-sm font-medium">{$n5t('n5_footage_search_group')}</h2>
      <a href={allHref} class="flex items-center text-sm text-primary hover:underline">
        {$n5t('n5_footage_view_all')}
        <Icon icon={mdiChevronRight} size="1.1em" aria-hidden />
      </a>
    </div>
    <div class="flex scrollbar-hidden gap-1 overflow-x-auto">
      {#each assets as asset (asset.id)}
        <a
          href={allHref}
          class="block aspect-video h-24 shrink-0 overflow-hidden rounded-md bg-subtle sm:h-32"
          title={asset.originalFileName}
        >
          <img
            src={getAssetMediaUrl({ id: asset.id, size: AssetMediaSize.Thumbnail, cacheKey: asset.thumbhash })}
            alt={asset.originalFileName}
            class="size-full object-cover"
            loading="lazy"
            draggable="false"
          />
        </a>
      {/each}
    </div>
  </section>
{/if}
