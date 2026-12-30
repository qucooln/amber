<script lang="ts">
  import { searchManager } from '#lib/managers/search-manager.svelte.ts';
  import { Route } from '#lib/route.ts';
  import { searchStore } from '#lib/stores/search.svelte.ts';
  import { getPeopleThumbnailUrl } from '#lib/utils.ts';
  import { AssetTypeEnum, getAllPeople, getExploreData, type PersonResponseDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiClockOutline, mdiHeartOutline, mdiMapMarkerOutline, mdiVideoOutline } from '@mdi/js';
  import { onMount } from 'svelte';
  import { n5t } from '../i18n.ts';

  // n5: the search page before anything is searched: the recent searches, people,
  // and quick filters (places, videos, favorites)
  let people = $state<PersonResponseDto[]>([]);
  let cities = $state<string[]>([]);

  onMount(() => {
    void getAllPeople({ withHidden: false, size: 8 })
      .then((response) => (people = response.people.filter((person) => person.name).slice(0, 8)))
      .catch(() => {});
    void getExploreData()
      .then((explore) => {
        const items = explore.find((item) => item.fieldName === 'exifInfo.city')?.items ?? [];
        cities = items.slice(0, 3).map((item) => item.value);
      })
      .catch(() => {});
  });

  const searchAgain = async (term: string) => {
    searchManager.filter.query = term;
    await searchManager.submit();
  };

  const quick = $derived([
    ...cities.map((city) => ({ label: city, icon: mdiMapMarkerOutline, href: Route.search({ city }) })),
    { label: $n5t('n5_nav_videos'), icon: mdiVideoOutline, href: Route.search({ type: AssetTypeEnum.Video }) },
    { label: $n5t('n5_nav_favorites'), icon: mdiHeartOutline, href: Route.search({ isFavorite: true }) },
  ]);
</script>

<div class="mx-auto flex w-full max-w-2xl flex-col px-4 pb-8" data-n5-search-home>
  {#if searchStore.savedSearchTerms.length > 0}
    <h2 class="pt-4 pb-2 text-[13px] text-n5-muted">{$n5t('n5_search_recent')}</h2>
    <div class="overflow-hidden rounded-xl bg-n5-surface">
      {#each searchStore.savedSearchTerms as term, index (term)}
        <button
          type="button"
          class={[
            'flex min-h-11 w-full items-center gap-3 px-4 text-start text-[15px] text-n5-fg hover:bg-n5-surface-2',
            index > 0 && 'border-t border-n5-line',
          ]}
          onclick={() => searchAgain(term)}
        >
          <Icon icon={mdiClockOutline} size="18" class="text-n5-muted" aria-hidden />
          <span class="truncate">{term}</span>
        </button>
      {/each}
    </div>
  {/if}

  {#if people.length > 0}
    <h2 class="pt-5 pb-2 text-[13px] text-n5-muted">{$n5t('n5_nav_people')}</h2>
    <div class="flex scrollbar-hidden gap-3.5 overflow-x-auto">
      {#each people as person (person.id)}
        <a href={Route.viewPerson(person)} class="flex w-[60px] shrink-0 flex-col items-center gap-1.5">
          <img
            src={getPeopleThumbnailUrl(person)}
            alt=""
            class="aspect-square w-full rounded-full bg-n5-surface object-cover"
          />
          <span class="w-full truncate text-center text-[12px] text-n5-fg">{person.name}</span>
        </a>
      {/each}
    </div>
  {/if}

  <h2 class="pt-6 pb-2 text-[13px] text-n5-muted">{$n5t('n5_search_quick')}</h2>
  <div class="flex flex-wrap gap-2">
    {#each quick as chip (chip.href)}
      <a
        href={chip.href}
        class="flex h-[34px] items-center gap-1.5 rounded-[10px] border border-n5-line bg-n5-surface px-3.5 text-[13.5px] text-n5-fg hover:bg-n5-surface-2"
      >
        <Icon icon={chip.icon} size="15" class="text-n5-muted" aria-hidden />{chip.label}
      </a>
    {/each}
  </div>
</div>
