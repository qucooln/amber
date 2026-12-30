<script lang="ts">
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import Timeline from '#lib/components/timeline/Timeline.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { AssetVisibility } from '@immich/sdk';
  import { locale } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { collections, loadCollections } from './collection/collections.svelte.ts';
  import type { FootageSpace } from './footage-spaces.svelte';
  import FootageBadge from './footage/FootageBadge.svelte';
  import FootageFilterBar from './footage/FootageFilterBar.svelte';
  import FootageResults from './footage/FootageResults.svelte';
  import FootageSelectionBar from './footage/FootageSelectionBar.svelte';
  import { loadFootageItems, searchFootage } from './footage/footage-data.ts';
  import {
    filterFromParams,
    filterToParams,
    isFiltered,
    matches,
    type FootageFilter,
    type FootageItem,
  } from './footage/footage-filter.ts';
  import { n5t } from './i18n.ts';
  import { marquee } from './marquee/marquee.ts';
  import { timelineMarquee } from './marquee/select-by-marquee.ts';
  import FootageUploads from './upload/FootageUploads.svelte';
  import UploadButton from './upload/UploadButton.svelte';
  import UploadDropZone from './upload/UploadDropZone.svelte';
  import { enqueueUploads, onUploadsFinished } from './upload/upload-queue.svelte.ts';

  interface Props {
    spaces: FootageSpace[];
  }

  let { spaces }: Props = $props();

  const SEARCH_LIMIT = 200;

  // n5: the footage of a space is the timeline of its internal user (members may read it, see server utils/access.ts)
  const space = $derived(spaces[0]);
  const options = $derived(
    space ? { userId: space.ownerUserId, visibility: AssetVisibility.Timeline, withStacked: true } : undefined,
  );

  // resolution, frame rate, color... of every clip, for the badges and the filter
  let items = $state<FootageItem[] | undefined>();
  // bumped after a delete: the items load again and the timeline starts over
  let version = $state(0);
  $effect(() => {
    const spaceId = space?.id;
    void version;
    if (!spaceId) {
      return;
    }
    let cancelled = false;
    void loadFootageItems(spaceId)
      .catch(() => [] as FootageItem[])
      .then((loaded) => {
        if (!cancelled) {
          items = loaded;
        }
      });
    return () => {
      cancelled = true;
    };
  });
  const itemsById = $derived(new Map((items ?? []).map((item) => [item.id, item])));

  $effect(() => {
    if (space && !collections.list) {
      void loadCollections().catch(() => {});
    }
  });
  const collectionNames = $derived(new Map((collections.list ?? []).map(({ id, name }) => [id, name])));

  // the filter lives in the page address, so reloading and the back button keep it
  const filter = $derived(filterFromParams(page.url.searchParams));
  const filtered = $derived(isFiltered(filter));
  const query = $derived(filter.q.trim());

  const setFilter = async (next: FootageFilter) => {
    assetMultiSelectManager.clear();
    const params = filterToParams(next, page.url.searchParams);
    // the scroll target of the timeline means nothing in the results
    params.delete('at');
    const search = params.toString();
    // keep the scroll position and the focus (the search box is being typed in)
    await goto(`${page.url.pathname}${search ? `?${search}` : ''}`, { replace: true, reset: false });
  };

  let searchResult = $state<{ query: string; ids: string[] } | undefined>();
  $effect(() => {
    const spaceId = space?.id;
    const searching = query;
    const language = $locale ?? undefined;
    if (!spaceId || !searching) {
      return;
    }
    let cancelled = false;
    void searchFootage(searching, { spaceId, limit: SEARCH_LIMIT, language })
      .catch(() => [] as string[])
      .then((ids) => {
        if (!cancelled) {
          searchResult = { query: searching, ids };
        }
      });
    return () => {
      cancelled = true;
    };
  });

  // newest first, or by search rank; undefined while loading
  const resultIds = $derived.by(() => {
    if (!filtered || !items) {
      return;
    }
    if (query) {
      if (searchResult?.query !== query) {
        return;
      }
      return searchResult.ids.filter((id) => {
        const item = itemsById.get(id);
        return item !== undefined && matches(item, filter);
      });
    }
    return items.filter((item) => matches(item, filter)).map(({ id }) => id);
  });

  // drag a box over the clips to select them (mouse); the timeline's clips are fetched when the mouse is let go
  const selectByBox = timelineMarquee();

  // uploads here go to 上传/<date> in the footage folder; the import runs on the server, so look again a little later
  const uploadTarget = `上传/${new Date().toISOString().slice(0, 10)}`;
  const upload = (files: File[]) => {
    if (space) {
      enqueueUploads(space.id, files);
    }
  };
  $effect(() =>
    onUploadsFinished(() => {
      for (const delay of [1500, 6000, 15_000]) {
        setTimeout(() => version++, delay);
      }
    }),
  );

  const handleEscape = () => {
    if (assetMultiSelectManager.selectionActive) {
      assetMultiSelectManager.clear();
    }
  };
</script>

{#if space && options}
  <div class="flex h-full flex-col">
    <div class="flex items-start gap-1">
      <div class="min-w-0 flex-1">
        <FootageFilterBar items={items ?? []} {filter} {collectionNames} onChange={setFilter} />
      </div>
      <UploadButton onFiles={upload} />
    </div>
    <UploadDropZone target={uploadTarget} onFiles={upload} class="min-h-0 flex-1">
      <div class="h-full">
        {#if filtered}
          <div class="h-full immich-scrollbar overflow-y-auto">
            <FootageResults ids={resultIds} {itemsById} />
          </div>
        {:else}
          {#key version}
            <div class="h-full" use:marquee={selectByBox}>
              <Timeline
                enableRouting={true}
                withStacked={true}
                {options}
                assetInteraction={assetMultiSelectManager}
                onEscape={handleEscape}
              >
                {#snippet customThumbnailLayout(asset)}
                  <FootageBadge item={itemsById.get(asset.id)} />
                {/snippet}
                {#snippet empty()}
                  <EmptyPlaceholder text={$n5t('n5_footage_empty')} class="mx-auto mt-10" />
                {/snippet}
              </Timeline>
            </div>
          {/key}
        {/if}
      </div>
    </UploadDropZone>
  </div>
  <FootageSelectionBar spaceId={space.id} onDeleted={() => version++} />
  <FootageUploads />
{:else}
  <EmptyPlaceholder text={$n5t('n5_footage_empty')} class="mx-auto mt-10" />
{/if}
