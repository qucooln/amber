<script lang="ts">
  import DeskIcon from '#lib/n5/theme/DeskIcon.svelte';
  import {
    mdiCheck,
    mdiChevronDown,
    mdiHeartOutline,
    mdiImageOutline,
    mdiMapMarkerOutline,
    mdiMotionPlayOutline,
    mdiVideoOutline,
  } from '@mdi/js';
  import { locale } from 'svelte-i18n';
  import { filterLibrary } from '../footage/footage-data.ts';
  import { facet, type FacetValue, type FootageFilter } from '../footage/footage-filter.ts';
  import { filterLabel, valueLabel } from '../footage/footage-labels.ts';
  import { n5t, type N5Message } from '../i18n.ts';
  import { libraryFilter, libraryVideos, toFacet } from '../library/library-filter.svelte.ts';
  import { CAPTURE, PHOTO_FILTERS, VIDEO, withoutPanelChips, type PhotoFilterKey } from '../search/photo-filters.ts';
  import { queryWithout, type QueryChip } from '../search/photo-query.ts';
  import { userSettings } from '../settings/user-settings.svelte.ts';
  import { reduceDeskMotion } from './amber-options.svelte.ts';
  import { kindWord, type Kind } from './lens-filter.svelte.ts';

  interface Props {
    filter: FootageFilter;
    onPhotos: boolean;
    favorite: boolean;
    filterCount: number;
    chips: QueryChip[];
    places: string[];
    onChange: (filter: FootageFilter, favorite?: boolean) => void;
    onClose: () => void;
  }

  let { filter, onPhotos, favorite, filterCount, chips, places, onChange, onClose }: Props = $props();
  const kinds: { key: Kind; icon: string; label: N5Message }[] = [
    { key: 'photo', icon: mdiImageOutline, label: 'n5_ins_photo' },
    { key: 'live', icon: mdiMotionPlayOutline, label: 'n5_ins_live' },
    { key: 'video', icon: mdiVideoOutline, label: 'n5_ins_video' },
  ];
  const groups = [
    { keys: CAPTURE, title: 'n5_desk_capture' },
    { keys: VIDEO, title: 'n5_desk_video_only' },
  ] as const;
  const collectionNames = new Map<string, string>();
  const number = (n: number) => n.toLocaleString($locale ?? undefined);
  const label = (key: PhotoFilterKey, value: string) => valueLabel($n5t, key, value, collectionNames);
  const countText = ({ count, photos }: FacetValue) => {
    const parts = [];
    if (photos) {
      parts.push($n5t('n5_filter_photos', { count: number(photos) }));
    }
    if (count || !photos) {
      parts.push($n5t('n5_filter_videos', { count: number(count) }));
    }
    return parts.join(' · ');
  };

  const mixed = $derived(userSettings.value.lensPhotos);
  const source = $derived(onPhotos ? libraryFilter.desktop : undefined);
  const selectedTypes = $derived(chips.filter((chip) => chip.kind === 'type').map((chip) => chip.type));
  const conflict = $derived(
    mixed &&
      selectedTypes.length > 0 &&
      !selectedTypes.includes('video') &&
      VIDEO.some((key) => filter[key].length > 0),
  );

  const videos = $derived(libraryVideos.items);
  let otherFacets = $state<{ camera: FacetValue[]; month: FacetValue[] }>();
  let videoError = $state(false);
  let captureError = $state(false);
  let key = $state<PhotoFilterKey>();
  let find = $state('');
  let trigger: HTMLButtonElement | undefined;

  const menuId = $props.id();
  const capture = $derived(key === 'camera' || key === 'month');
  const failed = $derived(capture && !source?.videoOnly ? source?.facetsFailed || captureError : videoError);
  // Compute only the open facet. Like mobile, the camera and date menus count photos too.
  const options = $derived.by(() => {
    if (!key) {
      return;
    }
    if ((key === 'camera' || key === 'month') && !source?.videoOnly) {
      return (source?.facets ?? otherFacets)?.[key];
    }
    return videos && facet(videos, filter, key);
  });

  const searchable = $derived(capture && (options?.length ?? 0) > 10);
  const visible = $derived.by(() => {
    const search = find.trim().toLowerCase().replaceAll(/\s+/g, '');
    const field = key;
    if (!searchable || !search || !field) {
      return options;
    }
    return options?.filter(({ value }) =>
      [value, label(field, value)].some((text) => text.toLowerCase().replaceAll(/\s+/g, '').includes(search)),
    );
  });

  $effect(() => {
    if (key && !capture && !videos && !videoError) {
      void libraryVideos.load().catch(() => (videoError = true));
    }
  });

  $effect(() => {
    if (!onPhotos && capture && !otherFacets && !captureError) {
      void filterLibrary([], [])
        .then(({ cameras, months }) => {
          otherFacets = { camera: toFacet(cameras, []), month: toFacet(months, []) };
        })
        .catch(() => (captureError = true));
    }
  });

  export function collapse(restoreFocus = false) {
    if (!key) return false;
    key = undefined;
    if (restoreFocus) trigger?.focus({ preventScroll: true });
    return true;
  }

  const toggleType = (kind: Kind) => {
    const q = selectedTypes.includes(kind)
      ? chips
          .filter((chip) => chip.kind !== 'type' || chip.type !== kind)
          .map((chip) => chip.text)
          .join(' ')
      : `${filter.q} ${kindWord(kind, $locale)}`.trim();
    onChange({ ...filter, q });
  };
  const togglePlace = (place: string) => {
    const chip = chips.find((chip) => chip.kind === 'place' && chip.name === place);
    onChange({ ...filter, q: chip ? queryWithout(chips, chip) : `${filter.q} ${place}`.trim() });
  };
  const choose = (field: PhotoFilterKey, value: string) => {
    const values = filter[field];
    onChange({ ...filter, [field]: values.includes(value) ? values.filter((v) => v !== value) : [...values, value] });
  };
  const reset = () => {
    const next = { ...filter, q: mixed ? withoutPanelChips(filter, chips, places) : filter.q };
    for (const field of PHOTO_FILTERS) {
      next[field] = [];
    }
    onChange(next, false);
    key = undefined;
  };
</script>

<div class="px-4 pb-4" class:motion={!reduceDeskMotion()}>
  <div class="flex min-h-12 items-center gap-2 border-b border-n5-line">
    <strong class="text-[14px] font-semibold">{$n5t('n5_search_filters')}</strong>
    <span aria-live="polite" class="me-auto text-xs text-n5-muted tabular-nums" data-n5-desk-matches>
      {#if source?.failed}
        {$n5t('n5_search_failed')}
      {:else if source?.count !== undefined}
        {$n5t('n5_desk_matches', { count: number(source.count) })}
      {:else if filterCount && onPhotos}
        {$n5t('n5_search_counting')}
      {/if}
    </span>
    <button type="button" data-n5-desk-filter-clear class="reset" disabled={!filterCount} onclick={reset}>
      {$n5t('n5_search_clear')}
    </button>
    <button
      type="button"
      data-n5-desk-filter-done
      class="rounded-md bg-n5-accent-bg px-3 py-1 text-[13px] font-semibold text-(--n5-nav-active) hover:bg-n5-fg/10"
      onclick={onClose}
    >
      {$n5t('n5_search_done')}
    </button>
  </div>
  {#if mixed}
    <div class="group-row">
      <span>{$n5t('n5_ins_types')}</span>
      <div>
        {#each kinds as kind (kind.key)}
          <button
            type="button"
            data-n5-desk-kind={kind.key}
            class="chip"
            aria-pressed={selectedTypes.includes(kind.key)}
            onclick={() => toggleType(kind.key)}
          >
            <DeskIcon icon={kind.icon} size="15" />{$n5t(kind.label)}
          </button>
        {/each}
        <button
          type="button"
          data-n5-desk-favorite
          class="chip"
          aria-pressed={favorite}
          onclick={() => onChange(filter, !favorite)}
        >
          <DeskIcon icon={mdiHeartOutline} size="15" />{$n5t('n5_nav_favorites')}
        </button>
      </div>
    </div>
  {/if}
  {#each groups as group (group.title)}
    <div class="group-row">
      <span>{$n5t(group.title)}</span>
      <div>
        {#each group.keys as field (field)}
          {const selected = $derived(filter[field])}
          <button
            type="button"
            data-n5-filter={field}
            class="chip"
            aria-expanded={key === field}
            aria-controls={key === field ? menuId : undefined}
            aria-haspopup="menu"
            aria-pressed={selected.length > 0}
            onclick={(event) => {
              find = '';
              trigger = event.currentTarget;
              key = key === field ? undefined : field;
            }}
          >
            <span class="truncate">
              {filterLabel($n5t, field)}{#if selected.length > 0}
                · {selected.length > 1 ? selected.length : label(field, selected[0])}{/if}
            </span>
            <span class={['shrink-0', key === field && 'rotate-180']}>
              <DeskIcon icon={mdiChevronDown} size="14" />
            </span>
          </button>
        {/each}
      </div>
    </div>
  {/each}
  {#if conflict}
    <p class="mt-3 text-xs text-(--n5-nav-active)">{$n5t('n5_desk_video_conflict')}</p>
  {/if}
  {#if key}
    {const field = $derived(key as PhotoFilterKey)}
    <div class="mt-3 border-t border-n5-line pt-2">
      <div class="mb-1 flex h-6 items-center justify-between text-xs text-n5-muted">
        {#if searchable}
          <input
            type="search"
            bind:value={find}
            data-n5-desk-find
            aria-label={$n5t('n5_desk_find', { field: filterLabel($n5t, field) })}
            placeholder={$n5t('n5_desk_find', { field: filterLabel($n5t, field) })}
            class="h-6 w-52 rounded-md bg-n5-surface px-2 text-n5-fg outline-none focus:ring-1 focus:ring-n5-accent"
            onkeydown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                if (!event.isComposing && visible?.length === 1) {
                  choose(field, visible[0].value);
                }
              }
            }}
          />
        {:else}
          <span>{filterLabel($n5t, field)}</span>
        {/if}
        {#if filter[field].length > 0}
          <button type="button" class="reset" onclick={() => onChange({ ...filter, [field]: [] })}>
            {$n5t('n5_footage_clear')}
          </button>
        {/if}
      </div>
      {#key field}
        <div
          id={menuId}
          role="menu"
          aria-label={filterLabel($n5t, field)}
          data-n5-filter-menu={field}
          class="-mx-1.5 max-h-[min(34vh,280px)] overflow-y-auto overscroll-contain"
        >
          {#if failed}
            <p class="p-2 text-xs text-n5-muted">{$n5t('n5_desk_options_failed')}</p>
          {:else if visible === undefined}
            <p class="p-2 text-xs text-n5-muted">{$n5t('n5_desk_loading')}</p>
          {:else}
            {#each visible as option (option.value)}
              {const selected = $derived(filter[field].includes(option.value))}
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={selected}
                onclick={() => choose(field, option.value)}
                class="flex min-h-8 w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-start hover:bg-n5-surface-2"
              >
                <span
                  class={[
                    'grid size-[15px] shrink-0 place-items-center rounded-[4px] border',
                    selected ? 'border-n5-accent bg-n5-accent text-(--n5-on-accent)' : 'border-n5-faint/60',
                  ]}
                >
                  {#if selected}<DeskIcon icon={mdiCheck} size="13" />{/if}
                </span>
                <span class="min-w-0 flex-1 truncate">{label(field, option.value)}</span>
                <span class="shrink-0 text-xs text-n5-muted tabular-nums">{countText(option)}</span>
              </button>
            {:else}
              <p class="p-2 text-xs text-n5-muted">
                {$n5t(
                  searchable && find.trim()
                    ? 'n5_search_none'
                    : !capture && videos?.length === 0
                      ? 'n5_desk_no_videos'
                      : 'n5_desk_no_options',
                )}
              </p>
            {/each}
          {/if}
        </div>
      {/key}
    </div>
  {:else if mixed && places.length > 0}
    <div class="group-row">
      <span>{$n5t('n5_ins_places')}</span>
      <div>
        {#each places as place (place)}
          <button
            type="button"
            class="chip"
            aria-pressed={chips.some((chip) => chip.kind === 'place' && chip.name === place)}
            onclick={() => togglePlace(place)}
          >
            <DeskIcon icon={mdiMapMarkerOutline} size="14" /><span class="truncate">{place}</span>
          </button>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .motion {
    animation: unfold 140ms ease-out;
  }
  @keyframes unfold {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
  }
  .group-row {
    display: flex;
    align-items: start;
    gap: 8px;
    margin-top: 12px;
  }
  .group-row > span {
    flex: 0 0 64px;
    color: var(--n5-muted);
    font-size: 12px;
    line-height: 30px;
  }
  .group-row > div {
    display: flex;
    gap: 6px;
    min-width: 0;
    flex-wrap: wrap;
  }
  .reset {
    color: var(--n5-muted);
    font-size: 12px;
    padding: 4px;
  }
  .reset:disabled {
    opacity: 0.45;
  }
  .reset:enabled:hover {
    color: var(--n5-fg);
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 5px;
    max-width: 100%;
    height: 30px;
    padding-inline: 10px;
    border: 1px solid var(--n5-line);
    border-radius: 7px;
    background: var(--n5-surface);
    white-space: nowrap;
  }
  .chip:hover {
    background: var(--n5-surface-2);
  }
  .chip[aria-expanded='true'] {
    border-color: var(--n5-accent);
  }
  .chip[aria-pressed='true'] {
    border-color: var(--n5-accent-line);
    color: var(--n5-nav-active);
    background: var(--n5-accent-bg);
  }
</style>
