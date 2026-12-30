<script lang="ts">
  import UserAvatar from '#lib/components/shared-components/UserAvatar.svelte';
  import { updateAlbumInfoMutation } from '#lib/queries/album.query.ts';
  import { executeMutation } from '#lib/queries/client.ts';
  import { Route } from '#lib/route.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { getAssetMediaUrl, getPeopleThumbnailUrl } from '#lib/utils.ts';
  import { getByteUnitString } from '#lib/utils/byte-units.ts';
  import {
    AssetMediaSize,
    getTimeBuckets,
    searchAssets,
    type AlbumResponseDto,
    type PersonResponseDto,
  } from '@immich/sdk';
  import { locale } from 'svelte-i18n';
  import { SvelteMap } from 'svelte/reactivity';
  import { goto } from '$app/navigation';
  import { SEPARATOR, albumNameSegments, folderHref } from '../album-path.ts';
  import InspectorPalette from '../desk/InspectorPalette.svelte';
  import InspectorTypes from '../desk/InspectorTypes.svelte';
  import { inspectorOpen } from '../desk/inspector-state.ts';
  import { peopleInPhotos, photoTones } from '../desk/inspector-stats.ts';
  import { kindWord } from '../desk/lens-filter.svelte.ts';
  import { spanText } from '../desk/span-text.ts';
  import { n5t } from '../i18n.ts';
  import { albumSummary, type AlbumSummary } from './album-summary.ts';

  // n5 (the album page's aside): what the album is, on the right of its photos: the
  // cover, the description, when, how many (photos and videos), how big, where (a click opens the place), which folder
  // it is in, who it is shared with, when it was made, and how many a year. The numbers are of your own photos in it
  // (the photos page's set, by album: library-set). The description in a box to write it in, as the design's
  // (upstream: under the title); the time as the page head says it
  // On phones this content is mounted only while the album sheet is open.
  // The desktop inspector preference must not hide it.
  let {
    album,
    isEditor = false,
    sheet = false,
  }: { album: AlbumResponseDto; isEditor?: boolean; sheet?: boolean } = $props();

  type Row = { label: string; count: number; href: string; image?: string };
  let people = $state<{ person: PersonResponseDto; count: number }[]>([]);
  let tones = $state<ReturnType<typeof photoTones>>([]);
  let sampled = $state(0);
  let hasVisiblePeople = $state(false);
  let expanded = $state<Record<string, boolean>>({});
  let summary = $state<AlbumSummary>();
  let incomplete = $state(false);
  let years = $state<{ year: number; count: number }[]>([]);

  $effect(() => {
    const id = album.id;
    const count = album.assetCount;
    years = [];
    summary = undefined;
    people = [];
    tones = [];
    sampled = 0;
    hasVisiblePeople = false;
    expanded = {};
    incomplete = false;
    if (!count || (!sheet && (!$inspectorOpen || mediaQueryManager.maxMd))) {
      return;
    }
    const controller = new AbortController();
    const onFailure = () => {
      if (!controller.signal.aborted) {
        incomplete = true;
      }
    };
    // A single, album-confined page supplies both thumbnails and visible people. No per-photo requests.
    void searchAssets(
      {
        metadataSearchDto: {
          filter: { albumIds: { any: [id] } },
          size: Math.min(256, count),
          withPeople: true,
          withExif: false,
        },
      },
      { signal: controller.signal },
    )
      .then(({ assets }) => {
        if (controller.signal.aborted) {
          return;
        }
        sampled = assets.items.length;
        tones = photoTones(assets.items);
        people = peopleInPhotos(assets.items);
        hasVisiblePeople = assets.items.some((asset) => asset.people?.some((person) => !person.isHidden));
      })
      .catch(onFailure);
    void albumSummary(id, count).then((value) => {
      if (!controller.signal.aborted) {
        summary = value;
        if (!value) {
          incomplete = true;
        }
      }
    });
    void getTimeBuckets({ albumId: id }, { signal: controller.signal })
      .then((buckets) => {
        if (controller.signal.aborted) {
          return;
        }
        const byYear = new SvelteMap<number, number>();
        for (const { timeBucket, count } of buckets) {
          const year = Number(timeBucket.slice(0, 4));
          byYear.set(year, (byYear.get(year) ?? 0) + count);
        }
        years = [...byYear].map(([year, count]) => ({ year, count })).sort((a, b) => a.year - b.year);
      })
      .catch(onFailure);
    return () => controller.abort();
  });

  const number = (value: number) => value.toLocaleString($locale ?? undefined);
  const when = $derived.by(() => {
    const start = album.startDate ?? summary?.from;
    const end = album.endDate ?? summary?.to;
    return start && end ? spanText(start, end, $locale ?? undefined) : '—';
  });
  let description = $derived(album.description);
  const saveDescription = () => {
    if (description === album.description) {
      return;
    }
    void executeMutation(
      () => updateAlbumInfoMutation({ error: { toast: 'errors.unable_to_save_album' } }),
      [{ id: album.id, updateAlbumDto: { description: description || null } }],
    );
  };
  const sample = $derived(
    sampled && sampled < album.assetCount ? $n5t('n5_ins_sample', { count: number(sampled) }) : undefined,
  );
  const inAlbum = (filter: { camera: string } | { q: string } | { person: string } | { place: string }) =>
    `${Route.photos()}?${new URLSearchParams({ album: album.id, ...filter })}`;
  const folders = $derived(
    albumNameSegments(album.albumName)
      .slice(0, -1)
      .map((name, index, all) => ({ name, href: folderHref(all.slice(0, index + 1).join(SEPARATOR)) })),
  );
  const sharedWith = $derived(album.albumUsers.slice(1).map(({ user }) => user));
  const most = $derived(Math.max(1, ...years.map(({ count }) => count)));
  const made = $derived(
    new Date(album.createdAt).toLocaleDateString($locale ?? undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
  );
</script>

{#snippet stats(key: string, title: string, rows: Row[], total: number, note?: string)}
  {#if rows.length > 0}
    <section class="border-t border-n5-line py-3.5" data-n5-album-stat={key}>
      <h5 class="mb-2 flex items-center gap-2 text-[12.5px] font-semibold">
        {title}
        {#if note}<small class="text-[11px] font-normal text-n5-muted">{note}</small>{/if}
        {#if rows.length > 4}
          <button
            type="button"
            class="ms-auto text-[11.5px] font-normal text-n5-muted hover:text-n5-accent-text"
            aria-expanded={!!expanded[key]}
            onclick={() => (expanded[key] = !expanded[key])}
          >
            {expanded[key] ? $n5t('n5_lensbar_less') : $n5t('n5_lensbar_more', { count: rows.length - 4 })}
          </button>
        {/if}
      </h5>
      {#each rows.slice(0, expanded[key] ? rows.length : 4) as row (row.href)}
        <a
          href={row.href}
          title={row.label}
          class="-mx-1 grid min-h-7 grid-cols-[1fr_24%_minmax(24px,max-content)] items-center gap-2 rounded-md px-1 text-[12px] hover:bg-n5-fg/5"
        >
          <span class="flex min-w-0 items-center gap-2">
            {#if row.image}
              <img alt="" src={row.image} loading="lazy" class="size-[21px] shrink-0 rounded-full object-cover" />
            {/if}
            <span class="truncate">{row.label}</span>
          </span>
          <span class="h-1 rounded-full bg-n5-fg/5">
            <span
              class="block h-full rounded-full bg-n5-accent"
              style:width="{Math.min(100, Math.max(3, (100 * row.count) / Math.max(1, total)))}%"
            ></span>
          </span>
          <span class="text-end text-n5-muted tabular-nums">{number(row.count)}</span>
        </a>
      {/each}
    </section>
  {/if}
{/snippet}

{#if sheet || $inspectorOpen}
  <aside
    class={sheet
      ? 'album-content'
      : 'hidden w-80 shrink-0 overflow-y-auto border-s border-n5-line bg-n5-bg text-n5-fg md:block'}
    data-n5-album-aside
  >
    {#if !sheet}
      <h5 class="sticky top-0 z-1 flex h-11 items-center bg-n5-bg px-[18px] text-[13px] font-[650]">
        {$n5t('n5_album_info')}
      </h5>
    {/if}
    <div class="px-[18px] pb-7">
      <div class={sheet ? 'flex items-center gap-4 py-2' : ''}>
        {#if !sheet || album.albumThumbnailAssetId}
          <div class={['overflow-hidden rounded-xl bg-n5-surface', sheet ? 'size-[88px] shrink-0' : 'aspect-4/3']}>
            {#if album.albumThumbnailAssetId}
              <img
                src={getAssetMediaUrl({ id: album.albumThumbnailAssetId, size: AssetMediaSize.Preview })}
                alt=""
                class="size-full object-cover"
              />
            {/if}
          </div>
        {/if}
        <div class="min-w-0">
          <h3 class={['font-semibold wrap-break-word', sheet ? 'text-[19px] leading-snug' : 'mt-3 text-sm']}>
            {albumNameSegments(album.albumName).at(-1)}
          </h3>
          <p class={['mt-1 text-n5-muted tabular-nums', sheet ? 'text-sm' : 'text-xs']}>
            {#if when !== '—'}{when} ·
            {/if}{$n5t('n5_items', { count: number(album.assetCount) })}
          </p>
        </div>
      </div>
      {#if sheet && incomplete}
        <p class="mt-3 text-[13px] text-n5-muted" role="status">{$n5t('n5_album_partial')}</p>
      {/if}
      {#if isEditor}
        <textarea
          bind:value={description}
          onblur={saveDescription}
          placeholder={$n5t('n5_add_description')}
          rows="2"
          class="mt-3 block min-h-14 w-full resize-y rounded-lg border-0 bg-n5-fg/5 px-2.5 py-2 text-[13px] leading-relaxed text-n5-fg outline-none placeholder:text-n5-muted focus:shadow-[0_0_0_1.5px_var(--n5-accent)]"
          data-n5-album-description></textarea>
      {:else if album.description}
        <p class="mt-3 text-[13px] leading-relaxed whitespace-pre-line text-n5-fg/85" data-n5-album-description>
          {album.description}
        </p>
      {/if}
      {#if summary && summary.count > 0}
        {#if summary.count !== album.assetCount}
          <p class="mt-3 text-[11.5px] text-n5-muted">{$n5t('n5_ins_mine', { count: number(summary.count) })}</p>
        {/if}
        <InspectorTypes types={summary.types} onselect={(kind) => void goto(inAlbum({ q: kindWord(kind, $locale) }))} />
      {/if}
      <InspectorPalette {tones} albumId={album.id} {sample} />
      {#if summary}
        {@render stats(
          'cameras',
          $n5t('n5_ins_cameras'),
          (summary.cameras ?? []).map(({ label, count }) => ({ label, count, href: inAlbum({ camera: label }) })),
          summary.count,
        )}
        {@render stats(
          'places',
          $n5t('n5_ins_places'),
          summary.places.map(({ label, count }) => ({
            label,
            count,
            href: inAlbum(sheet ? { place: label } : { q: label }),
          })),
          summary.count,
        )}
      {/if}
      {@render stats(
        'people',
        $n5t('n5_ins_people'),
        people.map(({ person, count }) => ({
          label: person.name ?? '',
          count,
          href: sheet ? inAlbum({ person: person.id }) : Route.viewPerson(person),
          image: getPeopleThumbnailUrl(person),
        })),
        sampled,
        sample,
      )}
      {#if sheet && hasVisiblePeople && people.length === 0}
        <section class="border-t border-n5-line py-3.5" data-n5-album-unnamed>
          <h5 class="font-semibold">{$n5t('n5_ins_people')}</h5>
          <a class="flex min-h-11 items-center justify-between gap-2 text-sm" href={Route.people()}>
            <span class="text-n5-muted">{$n5t('n5_album_name_hint')}</span>
            <span class="shrink-0 text-n5-accent-text">{$n5t('n5_people_name_them')} ›</span>
          </a>
        </section>
      {/if}
      <dl
        class="grid grid-cols-[52px_1fr] gap-x-3 gap-y-2.5 border-t border-n5-line pt-3.5 text-[12.5px] [&_dd]:min-w-0 [&_dt]:text-n5-muted"
      >
        {#if summary && summary.bytes > 0}
          <dt>{$n5t('n5_album_size')}</dt>
          <dd class="tabular-nums">{getByteUnitString(summary.bytes, $locale ?? undefined)}</dd>
        {/if}
        <dt>{$n5t('n5_album_where')}</dt>
        <dd>
          {#if folders.length > 0}
            {#each folders as folder, index (folder.href)}
              {#if index > 0}<span class="text-n5-muted"> › </span>{/if}<a
                href={folder.href}
                class="text-n5-accent-text hover:underline"
              >
                {folder.name}
              </a>
            {/each}
          {:else}
            <span class="text-n5-fg/70">{$n5t('n5_album_top_level')}</span>
          {/if}
        </dd>
        <dt>{$n5t('n5_table_shared')}</dt>
        <dd>
          {#if sharedWith.length > 0}
            <span class="flex flex-wrap items-center gap-1.5">
              {#each sharedWith as user (user.id)}
                <UserAvatar {user} size="sm" />
              {/each}
              <span>{sharedWith.map(({ name }) => name).join('、')}</span>
            </span>
          {:else}
            <span class="text-n5-fg/70">{$n5t('n5_album_not_shared')}</span>
          {/if}
        </dd>
        <dt>{$n5t('n5_album_made')}</dt>
        <dd>{made}</dd>
      </dl>
      {#if years.length > 0}
        <h6 class="mt-5 mb-2 text-[11px] font-[650] tracking-[0.06em] text-n5-muted">{$n5t('n5_album_per_year')}</h6>
        <div class={['flex items-end gap-[3px]', !sheet && 'h-[42px]']} data-n5-album-years>
          {#each years as { year, count } (year)}
            <a
              href={inAlbum({ q: String(year) })}
              class="flex min-w-0 flex-1 flex-col items-center gap-1 hover:text-n5-accent-text"
              title="{year} · {$n5t('n5_items', { count: number(count) })}"
            >
              {#if sheet}<span class="text-[11px] text-n5-muted tabular-nums">{number(count)}</span>{/if}
              <span
                class="w-full rounded-[2px] bg-n5-accent/70"
                style:height="{Math.max(2, (count / most) * (sheet ? 42 : 26))}px"
              ></span>
              <span class="font-mono text-[9.5px] text-n5-muted">{sheet ? year : String(year).slice(2)}</span>
            </a>
          {/each}
        </div>
      {/if}
    </div>
  </aside>
{/if}

<style>
  .album-content [data-n5-album-description] {
    margin-block: 8px;
    font-size: 15px;
    overflow-wrap: anywhere;
  }
  .album-content [data-n5-album-stat] a {
    min-height: 44px;
    font-size: 15px;
  }
  .album-content [data-n5-album-stat] img {
    width: 32px;
    height: 32px;
  }
  .album-content [data-n5-album-stat] button {
    min-height: 40px;
    margin-block: -8px;
    font-size: 13px;
  }
  .album-content :global([data-n5-ins-types] button) {
    padding-block: 10px;
  }
  .album-content :global([data-n5-ins-types] strong) {
    font-size: 18px;
  }
  .album-content :global([data-n5-ins-types] span),
  .album-content :global([data-n5-ins-tones] h5),
  .album-content h5,
  .album-content dl {
    font-size: 14px;
  }
  .album-content :global([data-n5-ins-tones] > div) {
    height: 30px;
  }
  .album-content [data-n5-album-years] {
    overflow-x: auto;
    gap: 6px;
  }
  .album-content [data-n5-album-years] > a {
    min-width: 46px;
  }
  .album-content [data-n5-album-years] > a > span:last-child {
    font-size: 11px;
  }
</style>
