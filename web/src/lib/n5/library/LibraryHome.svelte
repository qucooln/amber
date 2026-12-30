<script lang="ts">
  import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
  import { Route } from '#lib/route.ts';
  import {
    AssetVisibility,
    PartnerDirection,
    getAllSharedLinks,
    getAllTags,
    getAssetStatistics,
    getPartners,
    type PeopleResponseDto,
    type SearchExploreResponseDto,
  } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import {
    mdiAccountMultipleOutline,
    mdiArchiveOutline,
    mdiChevronRight,
    mdiClockOutline,
    mdiContentCopy,
    mdiDeleteOutline,
    mdiFileUploadOutline,
    mdiFolderOutline,
    mdiImageAlbum,
    mdiLinkVariant,
    mdiLockOutline,
    mdiStarOutline,
    mdiTagOutline,
    mdiToolboxOutline,
  } from '@mdi/js';
  import { createQuery } from '@tanstack/svelte-query';
  import { onMount } from 'svelte';
  import { locale } from 'svelte-i18n';
  import { n5t, type N5Message } from '../i18n.ts';
  import AlbumsSection from './AlbumsSection.svelte';
  import CollectionSections from './CollectionSections.svelte';
  import EditSection from './EditSection.svelte';
  import SectionHead from './SectionHead.svelte';

  // n5: the collections tab (合集重新组织). Top down by how often it is used and what it is:
  // albums (sub-albums as before), editing (a card in, the edit projects), what is sorted by itself (people, places),
  // what is shared, then the rest, seldom used, as a grid of tiles. Whatever is tapped opens under this tab, never in
  // the photos. Types and cameras are not here: the photos' search has them. Counts come in after the page shows, and
  // are left out when a request fails. The account is the avatar at the top right.
  interface Props {
    explore?: SearchExploreResponseDto[];
    people?: PeopleResponseDto;
  }

  let { explore = [], people }: Props = $props();
  type Count = 'tags' | 'archive' | 'trash' | 'partners';
  type Tile = { href: string; label: N5Message; icon: string; count?: Count };

  // the seldom used; the utilities last (geolocation and workflows have no other way in here)
  const more: Tile[] = [
    { href: Route.recentlyAdded(), label: 'n5_nav_recently_added', icon: mdiClockOutline },
    { href: Route.memories(), label: 'n5_nav_memories', icon: mdiStarOutline },
    { href: Route.tags(), label: 'n5_nav_tags', icon: mdiTagOutline, count: 'tags' },
    { href: Route.folders(), label: 'n5_nav_folders', icon: mdiFolderOutline },
    { href: Route.duplicatesUtility(), label: 'n5_nav_duplicates', icon: mdiContentCopy },
    { href: Route.largeFileUtility(), label: 'n5_nav_large_files', icon: mdiFileUploadOutline },
    { href: Route.archive(), label: 'n5_nav_archive', icon: mdiArchiveOutline, count: 'archive' },
    { href: Route.locked(), label: 'n5_nav_locked', icon: mdiLockOutline },
    { href: Route.trash(), label: 'n5_nav_trash', icon: mdiDeleteOutline, count: 'trash' },
    { href: Route.utilities(), label: 'n5_nav_utilities', icon: mdiToolboxOutline },
  ];

  let counts = $state<Partial<Record<Count, number>>>({});
  // the shared links still open, and when the first of them ends
  let links = $state<{ active: number; next?: string }>();

  const count = (key: Count, request: () => Promise<number>) =>
    request()
      .then((value) => (counts[key] = value))
      .catch(() => {});

  onMount(() => {
    void count('archive', () => getAssetStatistics({ visibility: AssetVisibility.Archive }).then(({ total }) => total));
    void count('trash', () => getAssetStatistics({ isTrashed: true }).then(({ total }) => total));
    void count('tags', () => getAllTags().then((tags) => tags.length));
    void count('partners', () =>
      getPartners({ direction: PartnerDirection.SharedBy }).then((partners) => partners.length),
    );
    void getAllSharedLinks({})
      .then((all) => {
        const now = Date.now();
        const open = all.filter((link) => !link.expiresAt || new Date(link.expiresAt).getTime() > now);
        const ends = open
          .map((link) => link.expiresAt)
          .filter((end): end is string => !!end)
          .sort();
        links = { active: open.length, next: ends[0] };
      })
      .catch(() => {});
  });

  // the same query as the albums on top: the shared ones (by the account or with it)
  const albumsQuery = createQuery(() => getAllAlbumsQuery());
  const sharedAlbums = $derived(albumsQuery.data?.filter((album) => album.shared).length);

  const format = (value: number) => value.toLocaleString($locale ?? undefined);
  const day = (date: string) =>
    new Date(date).toLocaleDateString($locale ?? undefined, { month: 'short', day: 'numeric' });
  const linksNote = $derived(
    links &&
      (links.next
        ? $n5t('n5_col_links_expiring', { count: format(links.active), date: day(links.next) })
        : $n5t('n5_col_links_active', { count: format(links.active) })),
  );
</script>

{#snippet row(href: string, label: N5Message, icon: string, value?: number, note?: string)}
  <a
    {href}
    class="flex min-h-[52px] items-center gap-3 px-3.5 text-[15px] text-n5-fg hover:bg-n5-surface-2 [&+&]:border-t-[0.5px] [&+&]:border-n5-line"
    data-n5-library-row={label}
  >
    <Icon {icon} size="21" class="shrink-0 text-n5-muted" />
    <span class="min-w-0 flex-1">
      <span class="block truncate">{$n5t(label)}</span>
      {#if note}<span class="block truncate text-[12px] text-n5-muted tabular-nums">{note}</span>{/if}
    </span>
    {#if value !== undefined}
      <span class="text-[13px] text-n5-muted tabular-nums">{format(value)}</span>
    {/if}
    <Icon
      icon={mdiChevronRight}
      size="18"
      class={value === undefined ? 'shrink-0 text-n5-faint' : '-ml-1 shrink-0 text-n5-faint'}
    />
  </a>
{/snippet}

<!-- a phone: one column; a computer: the page's whole width, people beside places and
     what is shared beside the rest -->
<div class="mx-auto flex max-w-2xl flex-col pb-6 md:mx-0 md:max-w-[1500px] md:px-2" data-n5-library>
  <AlbumsSection />
  <EditSection />
  <div class="md:grid md:grid-cols-2 md:gap-x-9 md:[&>section]:min-w-0">
    <CollectionSections {explore} {people} />
  </div>

  <div class="md:grid md:grid-cols-2 md:gap-x-9 md:[&>section]:min-w-0">
    <section class="pt-2 pb-3.5" data-n5-col-shared>
      <SectionHead title="n5_library_shared" />
      <div class="mx-[18px] overflow-hidden rounded-2xl bg-n5-surface">
        {@render row(Route.sharing(), 'n5_col_shared_albums', mdiImageAlbum, sharedAlbums)}
        {@render row(Route.sharedLinks(), 'n5_nav_shared_links', mdiLinkVariant, undefined, linksNote)}
        {@render row(Route.sharing(), 'n5_nav_partners', mdiAccountMultipleOutline, counts.partners)}
      </div>
    </section>

    <section class="pt-2 pb-3.5" data-n5-col-more>
      <SectionHead title="n5_col_more" />
      <div class="grid grid-cols-3 gap-2 px-[18px] md:grid-cols-5">
        {#each more as tile (tile.href)}
          <a
            href={tile.href}
            class="relative flex flex-col items-start gap-2 rounded-[14px] bg-n5-surface px-3 pt-3 pb-2.5 hover:bg-n5-surface-2"
            data-n5-library-row={tile.label}
          >
            <Icon icon={tile.icon} size="21" class="text-n5-muted" />
            <span class="max-w-full truncate text-[13.5px] font-semibold text-n5-fg">{$n5t(tile.label)}</span>
            {#if tile.count && counts[tile.count] !== undefined}
              <span class="absolute top-3 right-2.5 text-[12px] text-n5-faint tabular-nums">
                {format(counts[tile.count]!)}
              </span>
            {/if}
          </a>
        {/each}
      </div>
    </section>
  </div>
</div>
