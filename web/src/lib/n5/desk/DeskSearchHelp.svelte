<script lang="ts">
  import { Icon } from '@immich/ui';
  import { mdiClose, mdiHistory } from '@mdi/js';
  import { locale } from 'svelte-i18n';
  import type { FootageFilter } from '../footage/footage-filter.ts';
  import { filterLabel, valueLabel } from '../footage/footage-labels.ts';
  import { n5t, type N5Message } from '../i18n.ts';
  import { libraryFilter } from '../library/library-filter.svelte.ts';
  import type { LibrarySetField } from '../library/library-set.svelte.ts';
  import { relaxField } from '../search/photo-filters.ts';
  import type { QueryChip } from '../search/photo-query.ts';
  import { forgetSearch, recentSearches } from '../search/recent-searches.ts';
  import { userSettings } from '../settings/user-settings.svelte.ts';

  interface Props {
    filter: FootageFilter;
    chips: QueryChip[];
    onPhotos: boolean;
    pending: boolean;
    onRecall: (entry: string) => void;
    onRelax: (next: FootageFilter, field: LibrarySetField) => void;
    onCommand: () => void;
  }
  let { filter, chips, onPhotos, pending, onRecall, onRelax, onCommand }: Props = $props();
  let recent = $state(recentSearches());
  const result = $derived(onPhotos && !pending ? libraryFilter.desktop?.result : undefined);
  const emptyQuery = $derived(!filter.q && !result && !pending);
  const names = new Map<string, string>();
  const number = (n: number) => n.toLocaleString($locale ?? undefined);
  const fallback: Record<LibrarySetField, N5Message> = {
    marks: 'n5_lensbar_marks',
    albums: 'n5_ins_albums',
    places: 'n5_ins_places',
    people: 'n5_ins_people',
    when: 'n5_search_kind_when',
    cameras: 'n5_q_camera',
    months: 'n5_footage_filter_month',
    types: 'n5_ins_types',
    ids: 'n5_desk_video_conditions',
    text: 'n5_search_kind_text',
  };
</script>

<div class="mx-4 border-b border-n5-line py-3 text-[12px] text-n5-muted" data-n5-desk-help>
  <div class="flex items-center justify-between gap-2">
    <span aria-live="polite" class="tabular-nums" data-n5-desk-preview>
      {#if !onPhotos && filter.q}
        {$n5t('n5_desk_search_submit')}
      {:else if onPhotos && (pending || (filter.q && libraryFilter.desktop?.count === undefined && !libraryFilter.desktop?.failed))}
        {$n5t('n5_search_counting')}
      {:else if result?.count}
        <span class="font-medium text-n5-fg">
          {$n5t('n5_wb_photos_stats', { images: number(result.photos), videos: number(result.videos) })}
        </span>
        {#if result.years.length > 0}
          · {result.years[0]}{#if result.years.length > 1}–{result.years.at(-1)}{/if}
        {/if}
      {:else if result?.count === 0}
        {$n5t('n5_search_none')}
      {:else}
        {$n5t(userSettings.value.lensPhotos ? 'n5_desk_try_search' : 'n5_desk_search_video')}
      {/if}
    </span>
    <button
      type="button"
      class="flex shrink-0 items-center gap-1.5 rounded-sm px-1 py-0.5 hover:bg-n5-surface-2 hover:text-n5-fg"
      onclick={onCommand}
      data-n5-commands-hint
    >
      <kbd class="rounded-sm border border-n5-line bg-n5-surface px-1 font-mono leading-4">&gt;</kbd>
      {$n5t('n5_desk_commands')}
    </button>
  </div>
  {#if emptyQuery && recent.length > 0}
    <div class="mt-3 flex items-center gap-2" data-n5-desk-recent>
      <span class="shrink-0">{$n5t('n5_search_recent')}</span>
      <div class="flex min-w-0 gap-1.5 overflow-x-auto">
        {#each recent as entry (entry)}
          <div class="flex shrink-0 items-center rounded-md bg-n5-surface text-n5-fg">
            <button
              type="button"
              class="flex h-7 items-center gap-1 ps-2 hover:text-(--n5-nav-active)"
              title={entry}
              onclick={() => onRecall(entry)}
            >
              <Icon icon={mdiHistory} size="14" class="text-n5-muted" aria-hidden />
              <span class="max-w-36 truncate">{entry}</span>
            </button>
            <button
              type="button"
              class="grid size-6 place-items-center text-n5-muted hover:text-n5-fg"
              aria-label={$n5t('n5_desk_recent_remove', { label: entry })}
              onclick={() => {
                forgetSearch(entry);
                recent = recent.filter((other) => other !== entry);
              }}
            >
              <Icon icon={mdiClose} size="13" aria-hidden />
            </button>
          </div>
        {/each}
      </div>
    </div>
  {/if}
  {#if result?.count === 0}
    <div class="mt-1 flex flex-wrap gap-x-3">
      {#each result.relax.filter(({ count }) => count > 0) as option (option.field)}
        {const relaxed = $derived(relaxField(filter, chips, option.field))}
        {const values = $derived(
          relaxed.removed.flatMap((key) =>
            filter[key].map((value) =>
              key === 'collection' ? filterLabel($n5t, key) : valueLabel($n5t, key, value, names),
            ),
          ),
        )}
        {const label = $derived([...relaxed.labels, ...values].join(' · ') || $n5t(fallback[option.field]))}
        <button
          type="button"
          class="max-w-full truncate rounded-sm py-1 text-(--n5-nav-active) hover:underline"
          data-n5-desk-relax={option.field}
          onclick={() => onRelax(relaxed.next, option.field)}
        >
          {$n5t('n5_search_relax', { label, count: number(option.count) })}
        </button>
      {/each}
    </div>
  {/if}
</div>
