<script lang="ts">
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { keptTab } from '#lib/n5/shell/kept-tabs.svelte.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { openFileUploadDialog } from '#lib/utils/file-uploader.ts';
  import { Icon } from '@immich/ui';
  import { mdiClose, mdiMagnify } from '@mdi/js';
  import type { Snippet } from 'svelte';
  import { locale } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import UploadMenu from '../UploadMenu.svelte';
  import { commonFolder } from '../album-path.ts';
  import { collections, loadCollections } from '../collection/collections.svelte.ts';
  import { clearAlbums, setParam, toggleParam } from '../desk/lens-filter.svelte.ts';
  import FootageFilterBar from '../footage/FootageFilterBar.svelte';
  import FootageResults from '../footage/FootageResults.svelte';
  import { filterLibrary, searchFootage, type LibraryFilterResponse } from '../footage/footage-data.ts';
  import {
    FILTER_KEYS,
    filterFromParams,
    filterToParams,
    isFiltered,
    matches,
    type FootageFilter,
  } from '../footage/footage-filter.ts';
  import { n5t } from '../i18n.ts';
  import { NO_INSET, type LensInset } from '../lens/year-layout.ts';
  import PhotosSearchPanel from '../search/PhotosSearchPanel.svelte';
  import { photoFilterParams } from '../search/photo-filters.ts';
  import { conditionsOf, parseQuery, type QueryVocabulary } from '../search/photo-query.ts';
  import { sidebarAlbums } from '../sidebar-albums.svelte';
  import PhotosHeader from '../workbench/PhotosHeader.svelte';
  import { libraryFilter, libraryVideos, toFacet } from './library-filter.svelte.ts';
  import {
    LIBRARY_MARKS,
    createLibrarySet,
    librarySet,
    loadVocabulary,
    type LibraryMark,
    type LibrarySetConditions,
    type LibrarySetField,
    type LibraryVocabulary,
  } from './library-set.svelte.ts';
  import { MARK_LABEL } from './marks.ts';
  import type { PhotosPlace } from './photos-place.ts';

  // n5: the top of the photos page in the workbench look: the title with what the library holds, and the video
  // filter's chips (the same filter as the footage page, on the videos of your own photo library): on a computer always
  // there under the title; on a phone in the search panel the button at the top right drops,
  // what is set staying as one chip under the title. Filtered, the matching videos replace the timeline; not
  // filtered, the timeline is upstream's own (drag a box over it to select). On a phone the page's buttons sit in the
  // title row (upstream's navigation bar is hidden there)
  interface Props {
    children: Snippet;
    // what of the screen the floating title and the tab bar take on a phone (the timeline, the year and the rings keep
    // clear of it, and scroll on under it)
    inset?: LensInset;
    // where the photos are looking, for the title (a phone, the new photos page: photos-place.ts)
    place?: PhotosPlace;
    // a computer with the new photos page: filtered in place too, through the lens
    // bar on the left (lib/n5/desk/LensBar.svelte), in place of the filter bar
    deskLens?: boolean;
  }

  let { children, inset = $bindable(NO_INSET), place, deskLens = false }: Props = $props();

  // n5 (the photos to the screen's edges): on a phone the page runs under the status bar and the tab bar
  // (UserPageLayout's bleed); the title floats where every page's has it, over a blur of the page's own (iOS's is kept off,
  // app.html),
  // the photos scroll on under it, and under the blur. Measured: how far down the title reaches, how tall the tab bar is
  // (again when the page turns: the safe areas change with it, and so the title's place)
  let frame = $state<HTMLElement>();
  let top = $state<HTMLElement>();
  let bar = $state<HTMLElement>();
  $effect(() => {
    if (!mediaQueryManager.maxMd || !frame || !top || !bar) {
      inset = NO_INSET;
      return;
    }
    const [root, title, tabs] = [frame, top, bar];
    const observer = new ResizeObserver(() => {
      const next = { top: title.offsetTop + title.offsetHeight, bottom: tabs.offsetHeight };
      if (next.top !== inset.top || next.bottom !== inset.bottom) {
        inset = next;
      }
    });
    observer.observe(root);
    observer.observe(title);
    observer.observe(tabs);
    return () => observer.disconnect();
  });
  let searching = $state(false);

  const SEARCH_LIMIT = 200;

  // the filter lives in the page address, so reloading and the back button keep it
  // (the photos of a kept tab read the address they last showed with: hidden, the address is another page's and their
  // filter would go, and the photos be filtered again for nothing: lib/n5/shell/kept-tabs.svelte.ts)
  const kept = keptTab();
  const filter = $derived(filterFromParams((kept?.url ?? page.url).searchParams));
  // n5: the photos of some albums (an album's or a folder's «see in photos»), beside the filter
  const albumIds = $derived((kept?.url ?? page.url).searchParams.getAll('album'));
  // Album drill-down uses explicit records. A single-character name, namesakes and
  // places containing spaces cannot reliably be identified from a free-text query.
  const albumPerson = $derived((kept?.url ?? page.url).searchParams.get('person'));
  const albumPlace = $derived((kept?.url ?? page.url).searchParams.get('place'));
  const hasScope = $derived(albumIds.length > 0 || !!albumPerson || !!albumPlace);
  // n5: and of some marks (the lens bar's ratings and marks)
  const marks = $derived(
    (kept?.url ?? page.url).searchParams
      .getAll('mark')
      .filter((mark): mark is LibraryMark => (LIBRARY_MARKS as readonly string[]).includes(mark)),
  );
  const filtered = $derived(isFiltered(filter) || hasScope || marks.length > 0);
  const albumFilterLabel = $derived.by(() => {
    const names = albumIds
      .map((id) => sidebarAlbums.albums?.find((album) => album.id === id)?.albumName)
      .filter((name): name is string => !!name);
    if (names.length === 1) {
      return names[0];
    }
    const folder = names.length > 1 ? commonFolder(names) : '';
    return folder || $n5t('n5_albums_count', { count: albumIds.length });
  });
  // n5: on a phone a filter or a search keeps the page: its timeline, year and rings show
  // only what is found (a set: library-set.svelte.ts), so it can be seen from afar, over the years; the search is read
  // into conditions (when, where, who, camera, kind, what is in the photos: photo-query.ts). On a computer the matching
  // videos replace the timeline, as before
  const setMode = $derived(mediaQueryManager.maxMd || deskLens || hasScope);
  const query = $derived(setMode ? '' : filter.q.trim());
  $effect(() => {
    libraryFilter.filtered = filtered && !setMode;
    if (!filtered || setMode) {
      libraryFilter.results = [];
    }
  });

  // resolution, frame rate, color... of every video, for the chips
  let videoFailed = $state(false);
  const items = $derived(libraryVideos.items ?? (videoFailed ? [] : undefined));
  $effect(() => {
    void libraryVideos.load().catch(() => (videoFailed = true));
    if (!collections.list) {
      void loadCollections().catch(() => {});
    }
  });
  const itemsById = $derived(new Map((items ?? []).map((item) => [item.id, item])));
  const collectionNames = $derived(new Map((collections.list ?? []).map(({ id, name }) => [id, name])));

  const setFilter = async (next: FootageFilter, favorite?: boolean, relax?: LibrarySetField) => {
    assetMultiSelectManager.clear();
    // Update the query and favorite in a single navigation. Other marks and album scope stay in place.
    const params =
      favorite === undefined
        ? filterToParams(next, page.url.searchParams)
        : photoFilterParams(next, favorite, page.url.searchParams, relax);
    // the scroll target of the timeline means nothing in the results
    params.delete('at');
    const search = params.toString();
    await goto(`${page.url.pathname}${search ? `?${search}` : ''}`, { replace: true, reset: false });
  };

  let searchResult = $state<{ query: string; ids: string[] } | undefined>();
  $effect(() => {
    const searching = query;
    const language = $locale ?? undefined;
    if (!searching) {
      return;
    }
    let cancelled = false;
    void searchFootage(searching, { library: true, limit: SEARCH_LIMIT, language })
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

  // newest first, or by search rank (only videos: the search also finds photos); undefined while loading
  const resultIds = $derived.by(() => {
    if (!filtered) {
      return;
    }
    if (!videoOnly) {
      return failed ? [] : (current?.assetIds ?? undefined);
    }
    if (!items) {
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

  // the camera and the month are about photos and videos alike: counted and found by the server, over the same assets
  // as the header (so every menu adds up to it). Any other filter is about videos only, and so are the results then.
  const videoOnly = $derived(
    !setMode &&
      (query !== '' || FILTER_KEYS.some((key) => key !== 'camera' && key !== 'month' && filter[key].length > 0)),
  );
  const serverKey = $derived(JSON.stringify([filter.camera, filter.month]));
  let server = $state<{ key: string; response: LibraryFilterResponse }>();
  // the key the server could not answer (said so, instead of «searching» for ever)
  let failedKey = $state<string>();
  // asked again only when the camera or the month changes (read from the key: the filter is made anew from the address
  // each time it changes, which opening and closing the viewer does)
  $effect(() => {
    if (videoOnly) {
      return;
    }
    const key = serverKey;
    const [cameras, months] = JSON.parse(key) as [string[], string[]];
    let cancelled = false;
    void filterLibrary(cameras, months)
      .then((response) => {
        if (!cancelled) {
          server = { key, response };
        }
      })
      .catch(() => {
        if (!cancelled) {
          failedKey = key;
        }
      });
    return () => {
      cancelled = true;
    };
  });
  const current = $derived(!videoOnly && server?.key === serverKey ? server.response : undefined);
  const failed = $derived(!videoOnly && !current && failedKey === serverKey);

  // n5: the set (a phone): the places and the people the search knows, and the cameras of the filter's menu
  // (once a search is opened, or there is one)
  let vocabulary = $state<LibraryVocabulary>();
  $effect(() => {
    if (setMode && !vocabulary && (searching || filter.q.trim() || albumPerson)) {
      void loadVocabulary().then((loaded) => (vocabulary = loaded));
    }
  });
  const scopeChips = $derived([
    ...(albumPerson
      ? [
          {
            param: 'person' as const,
            label: vocabulary?.people.find(({ id }) => id === albumPerson)?.name || $n5t('n5_q_who'),
          },
        ]
      : []),
    ...(albumPlace ? [{ param: 'place' as const, label: albumPlace }] : []),
  ]);
  const searchScope = $derived<{ field: LibrarySetField; label: string }[]>([
    ...(albumIds.length > 0 ? [{ field: 'albums' as const, label: albumFilterLabel }] : []),
    ...scopeChips.map(({ param, label }) => ({
      field: param === 'person' ? ('people' as const) : ('places' as const),
      label,
    })),
  ]);
  const queryVocabulary = $derived<QueryVocabulary>({
    places: vocabulary?.places.map(({ name }) => name) ?? [],
    people: vocabulary?.people ?? [],
    cameras: server?.response.cameras.map(({ value }) => value) ?? [],
  });
  // what a filter and a search ask of the server (undefined: not yet known, the videos or the words still loading)
  const conditionsFor = (next: FootageFilter): LibrarySetConditions | undefined => {
    const text = next.q.trim();
    if (text && !vocabulary) {
      return;
    }
    const searched = conditionsOf(parseQuery(text, queryVocabulary));
    // the videos' own filters (resolution, frame rate, color...): the videos they keep
    let ids: string[] | undefined;
    if (FILTER_KEYS.some((key) => key !== 'camera' && key !== 'month' && next[key].length > 0)) {
      if (!items) {
        return;
      }
      const only = { ...next, camera: [], month: [], q: '' };
      ids = items.filter((item) => matches(item, only)).map(({ id }) => id);
    }
    // a camera searched for within those chosen: both
    let cameras = next.camera.length > 0 ? next.camera : undefined;
    if (searched.cameras) {
      cameras = cameras ? cameras.filter((label) => searched.cameras!.includes(label)) : searched.cameras;
    }
    return {
      cameras,
      months: next.month.length > 0 ? next.month : undefined,
      ids,
      when: searched.when,
      places: albumPlace ? [...new Set([albumPlace, ...(searched.places ?? [])])] : searched.places,
      people: albumPerson ? [...new Set([albumPerson, ...(searched.people ?? [])])] : searched.people,
      albums: albumIds.length > 0 ? albumIds : undefined,
      marks: marks.length > 0 ? marks : undefined,
      types: searched.types,
      text: searched.text,
      language: searched.text ? ($locale ?? undefined) : undefined,
    };
  };
  const setKey = $derived.by(() => {
    if (!setMode || !filtered) {
      return;
    }
    const conditions = conditionsFor(filter);
    return conditions ? JSON.stringify(conditions) : '';
  });
  let setFailed = $state<string>();
  $effect(() => {
    const key = setKey;
    if (key === undefined) {
      librarySet.conditions = undefined;
      librarySet.result = undefined;
      return;
    }
    // still loading: the last set stays meanwhile
    if (key === '') {
      return;
    }
    const conditions = JSON.parse(key) as LibrarySetConditions;
    const controller = new AbortController();
    void createLibrarySet(conditions, controller.signal)
      .then((result) => {
        librarySet.conditions = conditions;
        librarySet.result = result;
        setFailed = undefined;
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed = key;
        }
      });
    return () => controller.abort();
  });
  const setShown = $derived(
    setKey && librarySet.conditions && JSON.stringify(librarySet.conditions) === setKey ? librarySet.result : undefined,
  );
  // how many a filter and a search would find (the search panel, as it is typed)
  const countFor = async (next: FootageFilter, signal: AbortSignal) => {
    const conditions = conditionsFor(next);
    return conditions ? createLibrarySet(conditions, signal) : undefined;
  };

  // the last answer stays while the next one comes, so the menus do not flick to the videos' counts
  const facetsFor = $derived(
    (!videoOnly || setMode) && server
      ? {
          camera: toFacet(server.response.cameras, filter.camera),
          month: toFacet(server.response.months, filter.month),
        }
      : undefined,
  );

  $effect(() => {
    if (mediaQueryManager.maxMd) {
      return;
    }
    libraryFilter.desktop = {
      facets: facetsFor,
      facetsFailed: failed,
      videoOnly,
      count: setMode ? setShown?.count : resultIds?.length,
      result: setMode ? setShown : undefined,
      failed: setMode ? !!setKey && setFailed === setKey : failed,
    };
    return () => {
      libraryFilter.desktop = undefined;
    };
  });

  // «N photos · N videos» of what the results hold
  const number = (value: number) => value.toLocaleString($locale ?? undefined);
  const summary = $derived.by(() => {
    if (!filtered) {
      return;
    }
    if (videoOnly) {
      return resultIds ? $n5t('n5_filter_results_videos', { videos: number(resultIds.length) }) : undefined;
    }
    if (!current) {
      return;
    }
    const [values, chosen] =
      filter.camera.length > 0 ? [current.cameras, filter.camera] : [current.months, filter.month];
    const picked = values.filter(({ value }) => chosen.includes(value));
    const photos = picked.reduce((total, value) => total + value.photos, 0);
    const videos = picked.reduce((total, value) => total + value.videos, 0);
    // as in the menus: «28,140 photos», «5,204 photos · 3,186 videos», «270 videos»
    const parts = [];
    if (photos > 0) {
      parts.push($n5t('n5_filter_photos', { count: number(photos) }));
    }
    if (videos > 0 || photos === 0) {
      parts.push($n5t('n5_filter_videos', { count: number(videos) }));
    }
    return parts.join(' · ');
  });
</script>

<div
  bind:this={frame}
  class="relative flex h-full flex-col"
  data-n5-library-filter
  style:--n5-photos-top={inset.top + 'px'}
>
  <!-- n5: on a phone the photos blur toward the top, under the title (iOS's own blur kept off: app.html) -->
  <div class="n5-photos-edge md:hidden" aria-hidden="true">
    <span class="b5"></span><span class="b4"></span><span class="b3"></span><span class="b2"></span><span class="b1"
    ></span><span class="scrim"></span>
  </div>
  <!-- the tab bar's height (TabBar.svelte), measured -->
  <div bind:this={bar} class="n5-photos-bar md:hidden" aria-hidden="true"></div>
  <!-- n5: on a phone the title floats just below iOS's blur under the status bar -->
  <div bind:this={top} class="n5-photos-top px-2 md:pt-2">
    <!-- On desktop the year bands already show their own year and count.
         The page heading describes the library or filter, not the first band. -->
    <PhotosHeader
      selected={assetMultiSelectManager.assets.length}
      place={(filtered && !setMode) || (deskLens && place?.level === 'year') ? undefined : place}
      filtered={filtered && setMode}
      compact={deskLens}
    >
      {#snippet actions()}
        <div class="-me-1 flex items-center md:hidden">
          <button
            type="button"
            class="rounded-full p-1.5 text-n5-fg"
            aria-label={$n5t('n5_wb_search')}
            aria-expanded={searching}
            data-n5-photos-search
            onclick={() => (searching = true)}
          >
            <Icon icon={mdiMagnify} size="1.3em" aria-hidden />
          </button>
          <UploadMenu onUploadClick={() => openFileUploadDialog()} />
        </div>
      {/snippet}
    </PhotosHeader>
    {#if hasScope || marks.length > 0}
      <!-- n5: the albums shown (a folder's or an album's «see in photos»), the marks: to take off -->
      <div class="flex flex-wrap items-center gap-2 px-2 pb-2" data-n5-album-filter>
        {#if albumIds.length > 0}
          <span
            class="flex h-7 items-center gap-1.5 rounded-full bg-n5-accent-bg ps-3 pe-1 text-[12.5px] font-semibold text-n5-accent-text"
          >
            {albumFilterLabel}
            <button
              type="button"
              class="grid size-5 place-items-center rounded-full hover:bg-n5-fg/10"
              aria-label={$n5t('n5_clear')}
              onclick={clearAlbums}
            >
              <Icon icon={mdiClose} size="14" aria-hidden />
            </button>
          </span>
        {/if}
        {#each scopeChips as chip (chip.param)}
          <span
            class="flex h-7 max-w-full items-center gap-1.5 rounded-full bg-n5-accent-bg ps-3 pe-1 text-[12.5px] font-semibold text-n5-accent-text in-[.light]:text-n5-accent-deep"
            data-n5-album-scope={chip.param}
          >
            <span class="truncate">{chip.label}</span>
            <button
              type="button"
              class="grid size-6 shrink-0 place-items-center rounded-full hover:bg-n5-fg/10"
              aria-label="{$n5t('n5_clear')} {chip.label}"
              onclick={() => setParam(chip.param, [])}
            >
              <Icon icon={mdiClose} size="14" aria-hidden />
            </button>
          </span>
        {/each}
        {#each marks as mark (mark)}
          <span
            class="flex h-7 items-center gap-1.5 rounded-full bg-n5-accent-bg ps-3 pe-1 text-[12.5px] font-semibold text-n5-accent-text"
            data-n5-mark-filter={mark}
          >
            {$n5t(MARK_LABEL[mark])}
            <button
              type="button"
              class="grid size-5 place-items-center rounded-full hover:bg-n5-fg/10"
              aria-label="{$n5t('n5_clear')} {$n5t(MARK_LABEL[mark])}"
              onclick={() => toggleParam('mark', mark)}
            >
              <Icon icon={mdiClose} size="14" aria-hidden />
            </button>
          </span>
        {/each}
      </div>
    {/if}
    {#if mediaQueryManager.maxMd}
      <PhotosSearchPanel
        bind:open={searching}
        items={items ?? []}
        {filter}
        {collectionNames}
        {facetsFor}
        onChange={setFilter}
        vocabulary={queryVocabulary}
        count={countFor}
        scope={searchScope}
        {marks}
        result={setShown}
        resultFailed={!!setKey && setFailed === setKey}
        wordsReady={!!vocabulary}
        captureFailed={failed}
        videoState={videoFailed && !libraryVideos.items ? 'failed' : items ? 'ready' : 'loading'}
      />
    {:else if !deskLens}
      <FootageFilterBar
        items={items ?? []}
        {filter}
        {collectionNames}
        onChange={setFilter}
        search={false}
        {facetsFor}
        units
      />
    {/if}
  </div>
  <div class="relative min-h-0 flex-1">
    {#if filtered && setMode && (setShown?.count === 0 || setFailed === setKey)}
      <!-- n5: nothing found (the search panel tells what to take away), or the server could not say -->
      <div
        class="pointer-events-none absolute inset-x-0 z-1 px-6 text-center text-[15px] text-n5-muted"
        style:top={inset.top + 48 + 'px'}
        data-n5-set-empty
      >
        {$n5t(setFailed === setKey ? 'n5_search_failed' : 'n5_search_none')}
      </div>
    {/if}
    {#if filtered && !setMode}
      <div
        class="h-full immich-scrollbar overflow-y-auto px-2"
        style:padding-top={inset.top ? inset.top + 'px' : undefined}
        style:padding-bottom={inset.bottom ? inset.bottom + 16 + 'px' : undefined}
      >
        <FootageResults
          ids={resultIds}
          {itemsById}
          emptyText={$n5t(
            failed
              ? 'n5_library_filter_failed'
              : videoOnly
                ? 'n5_library_filter_empty'
                : 'n5_library_filter_empty_mixed',
          )}
          onAssets={(found) => (libraryFilter.results = found)}
          summary={failed ? '' : summary}
          library
        />
      </div>
    {:else}
      <!-- The photos page owns the selection box. A second listener here would also select hidden photos under the rings. -->
      <div class="h-full">
        {@render children()}
      </div>
    {/if}
  </div>
</div>

<style>
  @media (max-width: 767.98px) {
    .n5-photos-top {
      position: absolute;
      inset-inline: 0;
      /* where every page's title is ([data-n5-page-header], workbench.css) */
      top: max(env(safe-area-inset-top) + 4px, 12px);
      z-index: 10;
      text-shadow: 0 0 10px rgb(from var(--n5-bg) r g b / 0.55);
    }
    /* a progressive blur, as iOS's own over its apps' scrolling content: from the page's top (the status bar's lower
       edge on the home screen) down to the title's lower edge (--v), strongest at the top; below the title, where the
       first photos start, nothing: the photos blur only once they run under it. CSS has no blur varying over an
       element: five layers, each half the one above, each over a band of its own, the bands overlapping so that
       everywhere one of them is wholly there (half there, two would show the sharp photos through the blur: layers);
       all in the same box, the last band gone before its edge, so that no box's edge shows. Nothing on the box (an
       opacity, a filter, a mask, a will-change) would leave the layers nothing to blur; their radii stay literal
       (var() in a backdrop filter has failed in WebKit) */
    .n5-photos-edge {
      --v: var(--n5-photos-top);
      position: absolute;
      inset-inline: 0;
      top: 0;
      height: var(--v);
      z-index: 9;
      pointer-events: none;
    }
    /* under the viewer or a memory nothing of it shows: nothing to blur, a frame at a time */
    :global(body.asset-viewer-open) .n5-photos-edge,
    :global(body:has([data-testid='memory-viewer'])) .n5-photos-edge {
      display: none;
    }
    .n5-photos-edge > span {
      position: absolute;
      inset: 0;
    }
    .b1 {
      -webkit-backdrop-filter: blur(20px);
      backdrop-filter: blur(20px);
      mask-image: linear-gradient(#000 calc(var(--v) * 0.3), transparent calc(var(--v) * 0.45));
    }
    .b2 {
      -webkit-backdrop-filter: blur(10px);
      backdrop-filter: blur(10px);
      mask-image: linear-gradient(
        transparent calc(var(--v) * 0.15),
        #000 calc(var(--v) * 0.3),
        #000 calc(var(--v) * 0.45),
        transparent calc(var(--v) * 0.6)
      );
    }
    .b3 {
      -webkit-backdrop-filter: blur(5px);
      backdrop-filter: blur(5px);
      mask-image: linear-gradient(
        transparent calc(var(--v) * 0.3),
        #000 calc(var(--v) * 0.45),
        #000 calc(var(--v) * 0.6),
        transparent calc(var(--v) * 0.72)
      );
    }
    .b4 {
      -webkit-backdrop-filter: blur(2.5px);
      backdrop-filter: blur(2.5px);
      mask-image: linear-gradient(
        transparent calc(var(--v) * 0.45),
        #000 calc(var(--v) * 0.6),
        #000 calc(var(--v) * 0.72),
        transparent calc(var(--v) * 0.84)
      );
    }
    .b5 {
      -webkit-backdrop-filter: blur(1.25px);
      backdrop-filter: blur(1.25px);
      mask-image: linear-gradient(
        transparent calc(var(--v) * 0.6),
        #000 calc(var(--v) * 0.72),
        #000 calc(var(--v) * 0.84),
        transparent calc(var(--v) * 0.96)
      );
    }
    /* toward the page's color: wholly it at the top, where it meets the status bar's fill, then falling away fast (a
       curve, no bands), the photos' colors through below */
    .scrim {
      background: linear-gradient(
        rgb(from var(--n5-bg) r g b / 1) 0,
        rgb(from var(--n5-bg) r g b / 0.82) calc(var(--v) * 0.06),
        rgb(from var(--n5-bg) r g b / 0.6) calc(var(--v) * 0.15),
        rgb(from var(--n5-bg) r g b / 0.38) calc(var(--v) * 0.3),
        rgb(from var(--n5-bg) r g b / 0.2) calc(var(--v) * 0.5),
        rgb(from var(--n5-bg) r g b / 0.08) calc(var(--v) * 0.7),
        rgb(from var(--n5-bg) r g b / 0.02) calc(var(--v) * 0.85),
        rgb(from var(--n5-bg) r g b / 0) var(--v)
      );
    }
    .n5-photos-bar {
      position: absolute;
      visibility: hidden;
      pointer-events: none;
      bottom: 0;
      height: calc(env(safe-area-inset-bottom) + 78px);
    }
  }
  @media (max-width: 767.98px) and (prefers-contrast: more) {
    .scrim {
      background: linear-gradient(
        rgb(from var(--n5-bg) r g b / 1) 0,
        rgb(from var(--n5-bg) r g b / 0.85) calc(var(--v) * 0.6),
        rgb(from var(--n5-bg) r g b / 0) var(--v)
      );
    }
  }
</style>
