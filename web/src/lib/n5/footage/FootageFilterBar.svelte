<script lang="ts">
  import { clickOutside } from '#lib/actions/click-outside.ts';
  import { Icon } from '@immich/ui';
  import { mdiCheck, mdiChevronDown, mdiClose, mdiMagnify } from '@mdi/js';
  import { onDestroy } from 'svelte';
  import { locale } from 'svelte-i18n';
  import { n5t } from '../i18n.ts';
  import { PHOTO_FILTERS } from '../search/photo-filters.ts';
  import { roomBottom } from '../shell/bottom-bars.ts';
  import {
    FILTER_KEYS,
    emptyFilter,
    facet,
    isFiltered,
    matches,
    type FacetValue,
    type FilterKey,
    type FootageFilter,
    type FootageItem,
  } from './footage-filter.ts';
  import { filterLabel, valueLabel } from './footage-labels.ts';

  interface Props {
    items: FootageItem[];
    filter: FootageFilter;
    collectionNames: Map<string, string>;
    onChange: (filter: FootageFilter) => void;
    // the photos page searches its videos, not footage
    placeholder?: string;
    // the photos page has upstream's search at the top, so no search box among the chips there
    search?: boolean;
    // the photos page: counts of its own for some filters (the camera and the month over photos and videos), and every
    // count with its unit (photos / videos) and a total heading each menu, adding up to the page header
    facetsFor?: Partial<Record<FilterKey, FacetValue[]>>;
    units?: boolean;
    // The photos search panel expands options inline above the phone's keyboard.
    mobileSearch?: boolean;
    captureFailed?: boolean;
    videoState?: 'loading' | 'ready' | 'failed';
  }

  let {
    items,
    filter,
    collectionNames,
    onChange,
    placeholder,
    search = true,
    facetsFor = undefined,
    units = false,
    mobileSearch = false,
    captureFailed = false,
    videoState = 'ready',
  }: Props = $props();

  const SEARCH_DELAY_MS = 400;
  // wide enough for «iPhone 15 Pro Max  5,204 photos · 3,186 videos»
  const MENU_WIDTH = 320;

  // the search box follows the page address (back button, links from the top search)
  let query = $derived(filter.q);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(timer));

  const commitQuery = () => {
    clearTimeout(timer);
    if (query.trim() !== filter.q.trim()) {
      onChange({ ...filter, q: query });
    }
  };
  const onInput = () => {
    clearTimeout(timer);
    timer = setTimeout(commitQuery, SEARCH_DELAY_MS);
  };
  const clearQuery = () => {
    query = '';
    commitQuery();
  };

  const facets = $derived(
    Object.fromEntries(FILTER_KEYS.map((key) => [key, facetsFor?.[key] ?? facet(items, filter, key)])) as Record<
      FilterKey,
      FacetValue[]
    >,
  );

  const number = (value: number) => value.toLocaleString($locale ?? undefined);
  // «28,140 photos», «5,204 photos · 3,186 videos», «270 videos»
  const countText = ({ count, photos }: FacetValue) => {
    if (!units) {
      return String(count);
    }
    const parts = [];
    if (photos) {
      parts.push($n5t('n5_filter_photos', { count: number(photos) }));
    }
    if (count > 0 || !photos) {
      parts.push($n5t('n5_filter_videos', { count: number(count) }));
    }
    return parts.join(' · ');
  };
  // what a menu covers: photos and videos where the page counts both (they add up), else the videos the other filters
  // leave (a clip can be in several collections, ratings are «at least»: the rows need not add up to it)
  const totalText = (key: FilterKey) => {
    const values = facets[key];
    if (values.some((value) => value.photos !== undefined)) {
      const sum = (pick: (value: FacetValue) => number) => values.reduce((total, value) => total + pick(value), 0);
      return $n5t('n5_filter_total_mixed', {
        photos: number(sum((value) => value.photos ?? 0)),
        videos: number(sum((value) => value.count)),
      });
    }
    const videos = items.filter((item) => matches(item, filter, key)).length;
    return $n5t('n5_filter_total_videos', { videos: number(videos) });
  };
  // a filter with a single choice tells nothing (everything is 4K, nothing is rated yet, ...)
  const visibleKeys = $derived.by(() => {
    const useful = FILTER_KEYS.filter((key) => facets[key].length > 1 || filter[key].length > 0);
    return mobileSearch ? [...new Set([...PHOTO_FILTERS, ...useful])] : useful;
  });

  let openKey = $state<FilterKey | null>(null);
  let find = $state('');
  const capture = $derived(openKey === 'camera' || openKey === 'month');
  const loading = $derived(mobileSearch && (capture ? !facetsFor : videoState === 'loading'));
  const failed = $derived(mobileSearch && (capture ? captureFailed : videoState === 'failed'));
  const searchable = $derived(mobileSearch && capture && openKey && facets[openKey].length > 10);
  const compact = (text: string) => text.toLowerCase().replaceAll(/\s+/g, '');
  const visibleOptions = $derived.by(() => {
    const key = openKey;
    if (!key) {
      return [];
    }
    const needle = compact(find);
    const values = facets[key];
    if (!searchable || !needle) {
      return values;
    }
    return values.filter(
      ({ value }) =>
        compact(value).includes(needle) || compact(valueLabel($n5t, key, value, collectionNames)).includes(needle),
    );
  });
  let menu = $state<HTMLDivElement>();
  $effect(() => {
    if (mobileSearch && openKey && menu && !loading) {
      menu.scrollIntoView({ block: 'nearest' });
    }
  });

  let menuPosition = $state({ left: 0, top: 0, width: MENU_WIDTH, maxHeight: 400 });

  const toggleMenu = (key: FilterKey, event: MouseEvent) => {
    if (openKey === key) {
      openKey = null;
      return;
    }
    if (mobileSearch) {
      find = '';
      openKey = key;
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    // right under the chip on every screen; narrower on a phone, and scrolling when the room below runs out
    const width = Math.min(MENU_WIDTH, window.innerWidth - 16);
    const top = rect.bottom + 4;
    menuPosition = {
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      top,
      width,
      // above the bars docked at the bottom (the phone's tab bar…), which are drawn over everything
      maxHeight: Math.max(160, roomBottom() - top - 12),
    };
    openKey = key;
  };

  const choose = (key: FilterKey, value: string) => {
    const selected = filter[key];
    const next =
      key === 'rating'
        ? selected[0] === value
          ? []
          : [value]
        : selected.includes(value)
          ? selected.filter((candidate) => candidate !== value)
          : [...selected, value];
    onChange({ ...filter, [key]: next });
    if (key === 'rating') {
      openKey = null;
    }
  };

  const clearKey = (key: FilterKey) => {
    onChange({ ...filter, [key]: [] });
    openKey = null;
  };

  const clearAll = () => {
    clearTimeout(timer);
    query = '';
    openKey = null;
    onChange(emptyFilter());
  };

  const chipText = (key: FilterKey) => {
    const selected = filter[key];
    if (selected.length === 0) {
      return filterLabel($n5t, key);
    }
    if (selected.length === 1) {
      return `${filterLabel($n5t, key)} · ${valueLabel($n5t, key, selected[0], collectionNames)}`;
    }
    return `${filterLabel($n5t, key)} · ${selected.length}`;
  };
</script>

<!-- the menu belongs to this element, so clicking another chip switches menus instead of closing them -->
<div
  class={['flex shrink-0 flex-col gap-2 pb-2', !mobileSearch && 'sm:flex-row sm:items-center']}
  data-n5-footage-filter
  {@attach clickOutside({ onOutclick: () => (openKey = null), onEscape: () => (openKey = null) })}
>
  {#if search}
    <label
      class="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-gray-300 bg-light px-3 text-sm focus-within:border-primary sm:w-64 dark:border-gray-700"
    >
      <Icon icon={mdiMagnify} size="1.1em" class="shrink-0 text-gray-500" aria-hidden />
      <input
        type="search"
        class="min-w-0 flex-1 bg-transparent outline-none placeholder:text-gray-500 [&::-webkit-search-cancel-button]:hidden"
        placeholder={placeholder ?? $n5t('n5_footage_search_placeholder')}
        aria-label={$n5t('n5_footage_search')}
        bind:value={query}
        oninput={onInput}
        onkeydown={(event) => event.key === 'Enter' && commitQuery()}
      />
      {#if query}
        <button type="button" class="shrink-0 text-gray-500" aria-label={$n5t('n5_footage_clear')} onclick={clearQuery}>
          <Icon icon={mdiClose} size="1em" aria-hidden />
        </button>
      {/if}
    </label>
  {/if}

  <div
    class={[
      'flex gap-1.5',
      mobileSearch ? 'flex-wrap' : 'scrollbar-hidden overflow-x-auto sm:flex-wrap sm:overflow-visible',
    ]}
  >
    {#each visibleKeys as key (key)}
      {#if mobileSearch && key === 'resolution'}
        <h4 class="mt-1 w-full px-1 text-xs tracking-[0.12em] text-n5-muted" data-n5-phone-video-only>
          {$n5t('n5_desk_video_only')}
        </h4>
      {/if}
      <button
        type="button"
        data-n5-filter={key}
        aria-expanded={openKey === key}
        aria-haspopup={mobileSearch ? 'false' : 'true'}
        class={[
          // the workbench chip: the theme color only once it filters
          'flex shrink-0 items-center gap-1 border whitespace-nowrap',
          mobileSearch ? 'h-9 max-w-full rounded-lg px-2.5 text-[13px]' : 'h-7 rounded-md px-2.5 text-[12.5px]',
          mobileSearch && openKey === key && 'ring-1 ring-n5-accent',
          filter[key].length > 0
            ? 'border-(--n5-accent-line) bg-(--n5-accent-bg) text-(--n5-accent-text) in-[.light]:text-(--n5-accent-deep)'
            : 'border-n5-line bg-n5-surface text-n5-fg/85 hover:bg-n5-surface-2',
        ]}
        onclick={(event) => toggleMenu(key, event)}
      >
        <span class="truncate">{chipText(key)}</span>
        <Icon
          icon={mdiChevronDown}
          class={mobileSearch && openKey === key ? 'rotate-180' : ''}
          size="1em"
          aria-hidden
        />
      </button>
    {/each}
    {#if !mobileSearch && isFiltered(filter)}
      <button
        type="button"
        class="flex h-7 shrink-0 items-center rounded-md px-2 text-[12.5px] whitespace-nowrap text-n5-muted hover:text-n5-fg"
        onclick={clearAll}
      >
        {$n5t('n5_footage_clear_all')}
      </button>
    {/if}
  </div>

  {#if openKey}
    {const key = $derived(openKey as FilterKey)}
    <div
      role="dialog"
      aria-label={filterLabel($n5t, key)}
      data-n5-filter-menu={key}
      bind:this={menu}
      class={mobileSearch
        ? 'rounded-xl border border-n5-line bg-n5-surface p-2 text-n5-fg'
        : 'fixed z-20 overflow-y-auto rounded-xl border border-gray-200 bg-light p-2 shadow-xl dark:border-gray-700'}
      style:left={mobileSearch ? undefined : menuPosition.left + 'px'}
      style:top={mobileSearch ? undefined : menuPosition.top + 'px'}
      style:width={mobileSearch ? undefined : menuPosition.width + 'px'}
      style:max-height={mobileSearch ? undefined : menuPosition.maxHeight + 'px'}
    >
      {#if mobileSearch}
        <div class="flex items-center gap-3 px-1">
          {#if searchable && !loading && !failed}
            <label
              class="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-n5-line bg-n5-bg px-2.5 focus-within:border-n5-accent"
            >
              <Icon icon={mdiMagnify} size="16" class="shrink-0 text-n5-muted" aria-hidden />
              <input
                type="search"
                class="min-w-0 grow bg-transparent text-[16px] outline-none placeholder:text-n5-faint"
                data-n5-phone-find={key}
                bind:value={find}
                placeholder={$n5t('n5_desk_find', { field: filterLabel($n5t, key) })}
                aria-label={$n5t('n5_desk_find', { field: filterLabel($n5t, key) })}
                onkeydown={(event) => {
                  if (event.key === 'Enter' && !event.isComposing) {
                    event.preventDefault();
                    if (visibleOptions.length === 1) {
                      choose(key, visibleOptions[0].value);
                    }
                    event.currentTarget.blur();
                  }
                }}
              />
            </label>
          {:else}
            <h5 class="flex min-h-9 grow items-center text-sm font-medium">{filterLabel($n5t, key)}</h5>
          {/if}
          {#if filter[key].length > 0}
            <button
              type="button"
              data-n5-phone-filter-clear-key={key}
              class="h-9 shrink-0 px-1 text-[13px] text-n5-fg"
              aria-label="{$n5t('n5_footage_clear')} {filterLabel($n5t, key)}"
              onclick={() => clearKey(key)}
            >
              {$n5t('n5_footage_clear')}
            </button>
          {/if}
        </div>
      {/if}
      {#if failed || loading}
        <p class="px-1 py-2 text-xs text-n5-muted">{$n5t(failed ? 'n5_desk_options_failed' : 'n5_desk_loading')}</p>
      {:else}
        {#if units && (!mobileSearch || !find.trim())}
          <p class={['text-[12px] text-n5-muted', mobileSearch ? 'px-1 pt-1' : 'px-2 pt-1 pb-2']} data-n5-filter-total>
            {totalText(key)}
          </p>
        {/if}
        {#key key}
          <div class={mobileSearch ? 'mt-1 max-h-[min(29dvh,250px)] overflow-y-auto overscroll-contain' : 'contents'}>
            {#each visibleOptions as option (option.value)}
              {const value = $derived(option.value)}
              {const checked = $derived(filter[key].includes(value))}
              <button
                type="button"
                role={key === 'rating' ? 'menuitemradio' : 'menuitemcheckbox'}
                aria-checked={checked}
                class={[
                  'flex w-full items-center gap-2 rounded-lg p-2 text-start text-sm',
                  mobileSearch ? 'min-h-11 active:bg-n5-surface-2' : 'hover:bg-subtle',
                ]}
                onclick={() => choose(key, value)}
              >
                <span
                  class={[
                    'flex size-4 shrink-0 items-center justify-center border',
                    key === 'rating' ? 'rounded-full' : 'rounded-sm',
                    checked ? 'border-primary bg-primary text-light' : 'border-gray-400',
                  ]}
                >
                  {#if checked}<Icon icon={mdiCheck} size="0.8em" aria-hidden />{/if}
                </span>
                <span class="min-w-0 flex-1 truncate">{valueLabel($n5t, key, value, collectionNames)}</span>
                <span class={['shrink-0 text-xs tabular-nums', mobileSearch ? 'text-n5-muted' : 'text-gray-500']}>
                  {countText(option)}
                </span>
              </button>
            {:else}
              {#if mobileSearch}
                <p class="px-1 py-2 text-xs text-n5-muted">
                  {$n5t(
                    searchable && find.trim()
                      ? 'n5_search_none'
                      : capture || items.length > 0
                        ? 'n5_desk_no_options'
                        : 'n5_desk_no_videos',
                  )}
                </p>
              {/if}
            {/each}
          </div>
        {/key}
      {/if}
      {#if !mobileSearch && filter[key].length > 0}
        <button
          type="button"
          class="mt-1 w-full rounded-lg p-2 text-start text-sm text-primary hover:bg-subtle"
          onclick={() => clearKey(key)}
        >
          {$n5t('n5_footage_clear')}
        </button>
      {/if}
    </div>
  {/if}
</div>
