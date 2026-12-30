<script lang="ts">
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import { Route } from '#lib/route.ts';
  import { getAssetMediaUrl, getPeopleThumbnailUrl } from '#lib/utils.ts';
  import { AssetMediaSize, type PeopleResponseDto, type SearchExploreResponseDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiChevronRight, mdiMapOutline } from '@mdi/js';
  import { locale, t } from 'svelte-i18n';
  import { n5t, type N5Message } from '../i18n.ts';
  import { inLibrary } from '../shell/nav-model.ts';

  // n5: the explore tab: people in a row, places with the map, and
  // smart search by what is in the photos. Memories and recently added live in the library tab.
  interface Props {
    explore: SearchExploreResponseDto[];
    people: PeopleResponseDto;
  }

  let { explore, people }: Props = $props();

  const places = $derived(explore.find((item) => item.fieldName === 'exifInfo.city')?.items ?? []);
  const terms = $derived($n5t('n5_explore_terms').split(','));
</script>

{#snippet heading(title: N5Message, href: string, count?: number)}
  <div class="flex h-11 items-center justify-between pt-2">
    <h2 class="text-[19px] font-semibold text-n5-fg">{$n5t(title)}</h2>
    <a {href} class="flex h-11 items-center gap-0.5 text-[14px] text-n5-muted hover:text-n5-fg">
      {$n5t('n5_explore_all')}{#if count !== undefined}&nbsp;<span class="font-mono tabular-nums">
          {count.toLocaleString($locale ?? undefined)}
        </span>{/if}
      <Icon icon={mdiChevronRight} size="16" aria-hidden />
    </a>
  </div>
{/snippet}

<div class="flex flex-col gap-4 pb-6" data-n5-explore>
  {#if people.people.length > 0}
    <section data-n5-explore-people>
      {@render heading('n5_nav_people', Route.people(), people.total)}
      <div class="-mx-2 flex scrollbar-hidden gap-3.5 overflow-x-auto px-2 pt-2 pb-1 md:gap-5">
        {#each people.people.slice(0, 20) as person (person.id)}
          <a href={Route.viewPerson(person)} class="flex w-[72px] shrink-0 flex-col items-center gap-2 md:w-24">
            <img
              src={getPeopleThumbnailUrl(person)}
              alt=""
              class="aspect-square w-full rounded-full bg-n5-surface object-cover"
              loading="lazy"
            />
            <span class="w-full truncate text-center text-[13.5px] text-n5-fg">{person.name || '\u{A0}'}</span>
          </a>
        {/each}
      </div>
    </section>
  {/if}

  <section data-n5-explore-places>
    {@render heading('n5_nav_places', Route.places())}
    <div class="grid grid-cols-3 gap-2 pt-2 md:grid-cols-[repeat(auto-fill,minmax(170px,1fr))] md:gap-3">
      {#each places.slice(0, 11) as item (item.data.id)}
        <a
          href={inLibrary(Route.search({ city: item.value }))}
          class="relative block aspect-square overflow-hidden rounded-xl bg-n5-surface"
          data-n5-place={item.value}
        >
          <img
            src={getAssetMediaUrl({ id: item.data.id, size: AssetMediaSize.Thumbnail })}
            alt=""
            class="absolute inset-0 size-full object-cover"
            loading="lazy"
          />
          <span
            class="absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/70 to-transparent px-2.5 pt-6 pb-2 text-[15px] font-semibold text-white"
          >
            {item.value}
          </span>
        </a>
      {/each}
      <a
        href={Route.map()}
        class="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl bg-n5-surface text-[15px] text-n5-fg hover:bg-n5-surface-2"
        data-n5-map-tile
      >
        <Icon icon={mdiMapOutline} size="28" aria-hidden />{$n5t('n5_nav_map')}
      </a>
    </div>
  </section>

  <section data-n5-explore-content>
    <div class="flex h-11 items-center pt-2">
      <h2 class="text-[19px] font-semibold text-n5-fg">{$n5t('n5_explore_by_content')}</h2>
    </div>
    <div class="flex flex-wrap gap-2 pt-2">
      {#each terms as term (term)}
        <a
          href={Route.search({ query: term })}
          class="flex h-10 items-center rounded-[10px] border border-n5-line bg-n5-surface px-4 text-[15px] text-n5-fg hover:bg-n5-surface-2"
        >
          {term}
        </a>
      {/each}
    </div>
  </section>

  {#if people.people.length === 0 && places.length === 0}
    <EmptyPlaceholder text={$t('no_explore_results_message')} class="mx-auto mt-6" />
  {/if}
</div>
