<script lang="ts">
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import GalleryViewer from '#lib/components/shared-components/gallery-viewer/GalleryViewer.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import type { Viewport } from '#lib/managers/timeline-manager/types.ts';
  import type { AssetResponseDto } from '@immich/sdk';
  import { n5t } from '../i18n.ts';
  import LibraryBadge from '../library/LibraryBadge.svelte';
  import { marquee } from '../marquee/marquee.ts';
  import { gridMarquee } from '../marquee/select-by-marquee.ts';
  import FootageBadge from './FootageBadge.svelte';
  import { getFootageAssets } from './footage-data.ts';
  import type { FootageItem } from './footage-filter.ts';

  interface Props {
    // the matching clips, in the order to show them (newest first, or by search rank)
    ids: string[] | undefined;
    itemsById: Map<string, FootageItem>;
    emptyText?: string;
    // the clips shown, once loaded (the photos page selects them all from its selection bar)
    onAssets?: (assets: AssetResponseDto[]) => void;
    // the photos page: what the results hold («N photos · N videos»), and the thumbnail badges of the photo library
    summary?: string;
    library?: boolean;
  }

  let { ids, itemsById, emptyText, onAssets, summary, library = false }: Props = $props();

  // a camera can hold tens of thousands of photos: shown a page at a time, the next one as the grid nears its end
  const PAGE = 400;
  let loadingMore = false;

  let assets = $state<AssetResponseDto[]>([]);
  // raw: a $state proxy of the array would never be the same array as `ids`
  let loadedFor = $state.raw<string[] | undefined>();
  // the whole list is laid out (the wrapper grows with it), like collections do; what scrolls around it (the box on
  // the photos page, else the page) is the grid's window: its visible height, not the wrapper's. (With the wrapper's,
  // the whole list, every thumbnail was drawn and the next page asked for at once, again and again: a camera with thousands of
  // photos froze the page.)
  const viewport: Viewport = $state({ width: 0, height: 0 });
  let wrapper = $state<HTMLElement>();
  let scroller = $state<HTMLElement>();
  const scrollerOf = (element: HTMLElement) => {
    for (let at = element.parentElement; at; at = at.parentElement) {
      const { overflowY } = getComputedStyle(at);
      if (overflowY === 'auto' || overflowY === 'scroll') {
        return at;
      }
    }
  };
  let innerHeight = $state(0);
  let scrollerHeight = $state<number>();
  $effect(() => {
    if (!wrapper) {
      return;
    }
    const found = scrollerOf(wrapper);
    scroller = found;
    if (!found) {
      scrollerHeight = undefined;
      return;
    }
    const observer = new ResizeObserver(([entry]) => (scrollerHeight = entry.contentRect.height));
    observer.observe(found);
    return () => observer.disconnect();
  });
  // (never more than the screen: a box that does not scroll after all is as tall as the list)
  $effect(() => {
    viewport.height = Math.min(scrollerHeight ?? innerHeight, innerHeight);
  });

  $effect(() => {
    const wanted = ids;
    if (!wanted) {
      return;
    }
    let cancelled = false;
    const first = wanted.slice(0, PAGE);
    const load = first.length > 0 ? getFootageAssets(first) : Promise.resolve([]);
    void load
      .catch(() => [] as AssetResponseDto[])
      .then((found) => {
        if (!cancelled) {
          assets = found;
          loadedFor = wanted;
          onAssets?.(found);
        }
      });
    return () => {
      cancelled = true;
    };
  });

  const loading = $derived(!ids || loadedFor !== ids);

  const loadMore = async () => {
    const wanted = ids;
    if (loadingMore || loading || !wanted || assets.length >= wanted.length) {
      return;
    }
    loadingMore = true;
    try {
      const next = await getFootageAssets(wanted.slice(assets.length, assets.length + PAGE));
      if (wanted === ids) {
        assets = [...assets, ...next];
        onAssets?.(assets);
      }
    } catch {
      // the next scroll to the end tries again
    } finally {
      loadingMore = false;
    }
  };
  // drag a box over the clips to select them (mouse)
  const selectByBox = gridMarquee(() => assets);
</script>

<svelte:window bind:innerHeight />

<div data-n5-footage-results class="pb-4">
  <p class="px-1 pb-2 text-sm text-gray-500" aria-live="polite">
    {#if loading}
      {$n5t('n5_footage_searching')}
    {:else}
      {summary ?? $n5t('n5_footage_results', { count: ids?.length ?? assets.length })}
    {/if}
  </p>

  {#if !loading && assets.length === 0}
    <EmptyPlaceholder text={emptyText ?? $n5t('n5_footage_no_results')} class="mx-auto mt-10" />
  {:else if assets.length > 0}
    <div bind:this={wrapper} bind:clientWidth={viewport.width} class:opacity-60={loading} use:marquee={selectByBox}>
      <GalleryViewer
        {assets}
        assetInteraction={assetMultiSelectManager}
        {viewport}
        {scroller}
        allowDeletion={false}
        onEndReached={() => void loadMore()}
      >
        {#snippet thumbnailOverlay(asset)}
          {#if library}
            <LibraryBadge assetId={asset.id} icons={asset.isFavorite ? 1 : 0} />
          {:else}
            <FootageBadge item={itemsById.get(asset.id)} icons={asset.isFavorite ? 1 : 0} />
          {/if}
        {/snippet}
      </GalleryViewer>
    </div>
  {/if}
</div>
