<script lang="ts">
  import { Icon } from '@immich/ui';
  import {
    mdiClose,
    mdiHeartOutline,
    mdiHistory,
    mdiImageOutline,
    mdiMagnify,
    mdiMotionPlayOutline,
    mdiVideoOutline,
  } from '@mdi/js';
  import { untrack } from 'svelte';
  import { locale } from 'svelte-i18n';
  import { cubicOut } from 'svelte/easing';
  import { on } from 'svelte/events';
  import { fade, fly } from 'svelte/transition';
  import { kindWord, type Kind } from '../desk/lens-filter.svelte.ts';
  import FootageFilterBar from '../footage/FootageFilterBar.svelte';
  import {
    FILTER_KEYS,
    emptyFilter,
    isFiltered,
    type FacetValue,
    type FilterKey,
    type FootageFilter,
    type FootageItem,
  } from '../footage/footage-filter.ts';
  import { valueLabel } from '../footage/footage-labels.ts';
  import { n5t, type N5Message } from '../i18n.ts';
  import type { LibraryMark, LibrarySetField, LibrarySetResult } from '../library/library-set.svelte.ts';
  import { MARK_LABEL } from '../library/marks.ts';
  import { reducedMotion } from '../theme/motion.ts';
  import { relaxField, withoutPanelChips } from './photo-filters.ts';
  import { parseQuery, queryWithout, type QueryChip, type QueryChipKind, type QueryVocabulary } from './photo-query.ts';
  import { forgetSearch, recentSearches, rememberSearch } from './recent-searches.ts';

  // n5: the photos' search on a phone: the button at the top right drops a panel from the
  // top: a field and the filters that used to sit in a row under the title (camera, resolution, frame rate, color…).
  // The search in place: what is typed is read as it is typed into chips (when, where, who, camera, kind, what
  // is in the photos: photo-query.ts), each with its ✕, and how many it finds is told a moment after (or, nothing
  // found, what to take away to find some); «Done» or return keeps it, and the page shows only what it finds (its
  // timeline, year and rings: LibraryFilterView). Closed, the search's chips stay under the title, each with its ✕,
  // the filters as one chip.
  interface Props {
    open: boolean;
    items: FootageItem[];
    filter: FootageFilter;
    collectionNames: Map<string, string>;
    facetsFor?: Partial<Record<FilterKey, FacetValue[]>>;
    onChange: (filter: FootageFilter, favorite?: boolean, relax?: LibrarySetField) => void;
    scope: { field: LibrarySetField; label: string }[];
    marks: LibraryMark[];
    result?: LibrarySetResult;
    resultFailed: boolean;
    wordsReady: boolean;
    captureFailed: boolean;
    videoState: 'loading' | 'ready' | 'failed';
    // the words are read with these
    vocabulary: QueryVocabulary;
    // how many a filter and a search would find (undefined: not yet known)
    count: (filter: FootageFilter, signal: AbortSignal) => Promise<LibrarySetResult | undefined>;
  }

  let {
    open = $bindable(),
    items,
    filter,
    collectionNames,
    facetsFor,
    onChange,
    vocabulary,
    count,
    scope,
    marks,
    result,
    resultFailed,
    wordsReady,
    captureFailed,
    videoState,
  }: Props = $props();

  const kinds: { key: Kind; icon: string; label: N5Message }[] = [
    { key: 'photo', icon: mdiImageOutline, label: 'n5_ins_photo' },
    { key: 'live', icon: mdiMotionPlayOutline, label: 'n5_ins_live' },
    { key: 'video', icon: mdiVideoOutline, label: 'n5_ins_video' },
  ];

  // Constrain the scrolling list to the part of the phone above the software keyboard.
  let panelHeight = $state<number>();
  $effect(() => {
    const viewport = window.visualViewport;
    if (!open || !viewport) {
      return;
    }
    const resize = () => (panelHeight = viewport.height);
    resize();
    return on(viewport, 'resize', resize);
  });

  const COUNT_DELAY = 400;

  let query = $state('');
  let recent = $state<string[]>([]);
  // opened: the search as it is, the last ones
  $effect(() => {
    if (open) {
      query = untrack(() => filter.q);
      recent = recentSearches();
    }
  });

  const chips = $derived(parseQuery(query, vocabulary));
  const draft = $derived<FootageFilter>({ ...filter, q: query.trim() });
  const favorite = $derived(marks.includes('fav'));
  const filtered = $derived(isFiltered(draft) || marks.length > 0 || scope.length > 0);
  const draftKey = $derived(JSON.stringify([draft, marks, scope]));
  const selectedTypes = $derived(chips.filter((chip) => chip.kind === 'type').map((chip) => chip.type));
  const filterCount = $derived(
    FILTER_KEYS.reduce((n, key) => n + filter[key].length, 0) + selectedTypes.length + Number(favorite),
  );
  const toggleType = (kind: Kind) => {
    query = selectedTypes.includes(kind)
      ? chips
          .filter((chip) => chip.kind !== 'type' || chip.type !== kind)
          .map((chip) => chip.text)
          .join(' ')
      : `${query.trim()} ${kindWord(kind, $locale)}`.trim();
    onChange({ ...filter, q: query });
  };
  const reset = () => {
    query = withoutPanelChips(draft, chips, []);
    onChange({ ...emptyFilter(), q: query }, false);
  };

  let live = $state<{ key: string; result?: LibrarySetResult; failed?: boolean }>();
  $effect(() => {
    if (!open) {
      return;
    }
    const next = draft;
    const key = draftKey;
    // Committed filters already have a result from the timeline. Preview only an uncommitted edit.
    if (
      !filtered ||
      next.q === filter.q ||
      (next.q && !wordsReady) ||
      (videoState === 'loading' && VIDEO_KEYS.some((key) => next[key].length))
    ) {
      live = undefined;
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void count(next, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted && result) {
            live = { key, result };
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            live = { key, failed: true };
          }
        });
    }, COUNT_DELAY);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  });
  const found = $derived(
    draft.q === filter.q
      ? result || resultFailed
        ? { result, failed: resultFailed }
        : undefined
      : live?.key === draftKey
        ? live
        : undefined,
  );

  const keep = () => {
    const text = query.trim();
    if (text !== filter.q) {
      onChange({ ...filter, q: text });
    }
    rememberSearch(text);
    open = false;
  };

  const KIND_WORDS: Record<QueryChipKind, N5Message> = {
    when: 'n5_search_kind_when',
    place: 'n5_search_kind_place',
    person: 'n5_search_kind_person',
    camera: 'n5_search_kind_camera',
    type: 'n5_search_kind_type',
    text: 'n5_search_kind_text',
  };
  const chipLabel = (chip: QueryChip) => (chip.kind === 'person' ? chip.name : chip.text);

  // the filters (not the search) as words
  const filterWords = (keys: readonly FilterKey[]) =>
    keys.flatMap((key) => filter[key].map((value) => valueLabel($n5t, key, value, collectionNames)));
  const VIDEO_KEYS = FILTER_KEYS.filter((key) => key !== 'camera' && key !== 'month');

  // Server suggestions remove an entire field, including explicit album drill-downs.
  const relaxLabel = (field: LibrarySetField) => {
    const { labels, removed } = relaxField(draft, chips, field);
    const fixed =
      field === 'marks'
        ? marks.map((mark) => $n5t(MARK_LABEL[mark]))
        : scope.filter((item) => item.field === field).map((item) => item.label);
    return [...fixed, ...labels, ...filterWords(removed)].join(' · ');
  };
  const relax = (field: LibrarySetField) => {
    const { next } = relaxField(draft, chips, field);
    query = next.q;
    onChange(next, favorite, field);
  };

  const number = (value: number) => value.toLocaleString($locale ?? undefined);
  const summaryOf = (result: LibrarySetResult) => {
    const parts = [];
    if (result.photos > 0) {
      parts.push($n5t('n5_filter_photos', { count: number(result.photos) }));
    }
    if (result.videos > 0) {
      parts.push($n5t('n5_filter_videos', { count: number(result.videos) }));
    }
    const [first, last] = [result.years[0], result.years.at(-1)];
    if (first !== undefined) {
      parts.push(first === last ? String(first) : `${first}–${last}`);
    }
    return parts.join(' · ');
  };

  // closed: the search's chips, and the filters as one chip («ILCE-7RM4A · 4K +2»)
  const keptChips = $derived(parseQuery(filter.q, vocabulary));
  const chosen = $derived(filterWords(FILTER_KEYS));
  const filterSummary = $derived(
    chosen.length > 2 ? `${chosen.slice(0, 2).join(' · ')} +${chosen.length - 2}` : chosen.join(' · '),
  );
  const clearFilters = () => onChange({ ...emptyFilter(), q: filter.q });

  const duration = () => (reducedMotion() ? 0 : 220);
</script>

{#snippet chip(kind: string | undefined, label: string, onRemove: () => void, onTap?: () => void)}
  <span
    class="inline-flex h-8 max-w-full shrink-0 items-center rounded-full border border-(--n5-accent-line) bg-(--n5-accent-bg) text-[13px] text-(--n5-accent-text) in-[.light]:text-(--n5-accent-deep)"
    data-n5-query-chip
  >
    <button type="button" class="flex min-w-0 items-center gap-1.5 ps-3 pe-1" onclick={onTap}>
      {#if kind}<em class="shrink-0 text-[11px] not-italic opacity-70">{kind}</em>{/if}
      <span class="min-w-0 truncate">{label}</span>
    </button>
    <button
      type="button"
      class="flex size-8 shrink-0 items-center justify-center"
      aria-label={$n5t('n5_search_remove', { label })}
      onclick={onRemove}
    >
      <Icon icon={mdiClose} size="15" aria-hidden />
    </button>
  </span>
{/snippet}

{#if (keptChips.length > 0 || chosen.length > 0) && !open}
  <div class="flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-2 pb-2" data-n5-search-chip>
    {#each keptChips as kept, index (index)}
      {@render chip(
        $n5t(KIND_WORDS[kept.kind]),
        chipLabel(kept),
        () => onChange({ ...filter, q: queryWithout(keptChips, kept) }),
        () => (open = true),
      )}
    {/each}
    {#if chosen.length > 0}
      {@render chip(undefined, filterSummary, clearFilters, () => (open = true))}
    {/if}
  </div>
{/if}

{#if open}
  <div class="fixed inset-0 z-40" data-n5-search-panel>
    <button
      type="button"
      class="absolute inset-0 bg-black/40"
      aria-label={$n5t('n5_search_done')}
      tabindex="-1"
      onclick={keep}
      transition:fade={{ duration: duration() }}
    ></button>
    <div
      class="relative flex max-h-dvh flex-col overflow-hidden rounded-b-[22px] bg-n5-bg pt-[env(safe-area-inset-top)] shadow-2xl"
      style:max-height={panelHeight ? `${panelHeight}px` : undefined}
      transition:fly={{ y: -24, duration: duration(), easing: cubicOut }}
    >
      <form
        class="flex shrink-0 items-center gap-3 px-4 pt-3 pb-2"
        onsubmit={(event) => {
          event.preventDefault();
          keep();
        }}
      >
        <label class="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-n5-surface px-4">
          <Icon icon={mdiMagnify} size="19" class="shrink-0 text-n5-muted" aria-hidden />
          <!-- svelte-ignore a11y_autofocus -->
          <input
            type="search"
            enterkeyhint="search"
            autofocus
            bind:value={query}
            placeholder={$n5t('n5_search_photos')}
            aria-label={$n5t('n5_search_photos')}
            class="min-w-0 flex-1 bg-transparent text-[16px] text-n5-fg outline-none placeholder:text-n5-faint [&::-webkit-search-cancel-button]:hidden"
            data-n5-search-input
          />
        </label>
        <button type="submit" class="shrink-0 text-[16px] font-semibold text-n5-accent">
          {$n5t('n5_search_done')}
        </button>
      </form>

      <div class="min-h-0 overflow-y-auto overscroll-contain pb-2">
        {#if chips.length > 0 || scope.length > 0}
          <div class="flex flex-wrap gap-1.5 px-4 pt-3" data-n5-search-chips>
            {#each scope as item (item.field)}
              {@render chip(undefined, item.label, () => onChange(draft, favorite, item.field))}
            {/each}
            {#each chips as typed, index (index)}
              {@render chip($n5t(KIND_WORDS[typed.kind]), chipLabel(typed), () => (query = queryWithout(chips, typed)))}
            {/each}
          </div>
        {/if}

        {#if filtered}
          <div class="px-5 pt-2.5 text-[13px] tabular-nums" data-n5-search-found aria-live="polite">
            {#if !found}
              <span class="text-n5-muted">{$n5t('n5_search_counting')}</span>
            {:else if found.failed || !found.result}
              <span class="text-n5-muted">{$n5t('n5_search_failed')}</span>
            {:else if found.result.count > 0}
              <span class="font-medium text-n5-fg">{summaryOf(found.result)}</span>
            {:else}
              <span class="text-n5-muted">{$n5t('n5_search_none')}</span>
              {#each found.result.relax.filter(({ count, field }) => count > 0 && relaxLabel(field)) as option (option.field)}
                <button
                  type="button"
                  class="mt-1.5 block text-start text-n5-accent"
                  data-n5-search-relax={option.field}
                  onclick={() => relax(option.field)}
                >
                  {$n5t('n5_search_relax', { label: relaxLabel(option.field), count: number(option.count) })}
                </button>
              {/each}
            {/if}
          </div>
        {:else}
          <p class="px-5 pt-2 text-[12px] text-n5-muted">{$n5t('n5_search_hint')}</p>
        {/if}

        {#if query.trim() === '' && recent.length > 0}
          <h3 class="px-5 pt-4 pb-1 text-xs tracking-[0.2em] text-n5-muted">{$n5t('n5_search_recent')}</h3>
          <ul class="flex scrollbar-hidden gap-1.5 overflow-x-auto px-4" data-n5-search-recent>
            {#each recent as entry (entry)}
              <li class="flex max-w-[75%] shrink-0 items-center rounded-full bg-n5-surface">
                <button
                  type="button"
                  class="flex min-w-0 items-center gap-1.5 py-2 ps-3 text-start text-[14px] text-n5-fg"
                  onclick={() => (query = entry)}
                >
                  <Icon icon={mdiHistory} size="18" class="shrink-0 text-n5-muted" aria-hidden />
                  <span class="min-w-0 truncate">{entry}</span>
                </button>
                <button
                  type="button"
                  class="grid size-9 shrink-0 place-items-center rounded-full text-n5-muted"
                  aria-label={$n5t('n5_desk_recent_remove', { label: entry })}
                  onclick={() => {
                    forgetSearch(entry);
                    recent = recent.filter((other) => other !== entry);
                  }}
                >
                  <Icon icon={mdiClose} size="15" aria-hidden />
                </button>
              </li>
            {/each}
          </ul>
        {/if}

        <div class="mt-2 flex min-h-9 items-center gap-2 px-5 text-xs text-n5-muted">
          <h3 class="tracking-[0.15em]">{$n5t('n5_search_filters')}</h3>
          {#if filterCount}
            <span data-n5-phone-filter-count>{$n5t('n5_search_conditions', { count: filterCount })}</span>
            <button
              type="button"
              class="ms-auto -me-2 p-2 text-[13px] text-n5-fg"
              onclick={reset}
              data-n5-phone-filter-clear
            >
              {$n5t('n5_search_clear')}
            </button>
          {/if}
        </div>
        <div class="mb-2 flex flex-wrap gap-1.5 px-4">
          {#each kinds as kind (kind.key)}
            <button
              type="button"
              class="quick"
              aria-pressed={selectedTypes.includes(kind.key)}
              onclick={() => toggleType(kind.key)}
              data-n5-phone-kind={kind.key}
            >
              <Icon icon={kind.icon} size="16" aria-hidden />{$n5t(kind.label)}
            </button>
          {/each}
          <button
            type="button"
            class="quick"
            aria-pressed={favorite}
            onclick={() => onChange(draft, !favorite)}
            data-n5-phone-favorite
          >
            <Icon icon={mdiHeartOutline} size="16" aria-hidden />{$n5t('n5_nav_favorites')}
          </button>
        </div>
        {#if selectedTypes.length > 0 && !selectedTypes.includes('video') && VIDEO_KEYS.some((key) => filter[key].length > 0)}
          <p class="mb-2 px-5 text-xs text-n5-muted">{$n5t('n5_desk_video_conflict')}</p>
        {/if}
        <div class="px-4">
          <FootageFilterBar
            {items}
            filter={{ ...filter, q: '' }}
            {collectionNames}
            onChange={(next) => onChange({ ...next, q: draft.q })}
            search={false}
            {facetsFor}
            units
            mobileSearch
            {captureFailed}
            {videoState}
          />
        </div>
      </div>
    </div>
  </div>
{/if}

<style>
  .quick {
    display: flex;
    flex: 1 0 auto;
    gap: 5px;
    justify-content: center;
    align-items: center;
    min-height: 36px;
    padding-inline: 8px;
    border: 1px solid var(--n5-line);
    border-radius: 9px;
    background: var(--n5-surface);
    font-size: 14px;
  }
  .quick[aria-pressed='true'] {
    border-color: var(--n5-accent-line);
    background: var(--n5-accent-bg);
    color: var(--n5-accent-text);
  }
  :global(.light) .quick[aria-pressed='true'] {
    color: var(--n5-accent-deep);
  }
</style>
