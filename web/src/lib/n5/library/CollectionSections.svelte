<script lang="ts">
  import { Route } from '#lib/route.ts';
  import { getAssetMediaUrl, getPeopleThumbnailUrl } from '#lib/utils.ts';
  import { AssetMediaSize, type PeopleResponseDto, type SearchExploreResponseDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiMapMarkerOutline } from '@mdi/js';
  import { n5t } from '../i18n.ts';
  import { inLibrary } from '../shell/nav-model.ts';
  import MapCard from './MapCard.svelte';
  import SectionHead from './SectionHead.svelte';

  // n5: what the collections tab sorts by itself: people (where faces were found), then
  // places, the map first. A place opens its photos under the collections tab too (nav-model), not in the photos
  interface Props {
    explore: SearchExploreResponseDto[];
    people?: PeopleResponseDto;
  }

  let { explore, people }: Props = $props();

  const ROW = 12;
  const places = $derived(explore.find((item) => item.fieldName === 'exifInfo.city')?.items.slice(0, ROW - 1) ?? []);
</script>

{#snippet place(href: string, name: string, src?: string)}
  <a {href} class="w-[104px] shrink-0" data-n5-col-place={name}>
    <span class="relative grid size-[104px] place-items-center overflow-hidden rounded-[14px] bg-n5-surface">
      {#if src}
        <img {src} alt="" class="absolute inset-0 size-full object-cover" loading="lazy" />
      {:else}
        <Icon icon={mdiMapMarkerOutline} size="34" class="text-n5-muted" aria-hidden />
      {/if}
    </span>
    <span class="mt-1.5 block truncate text-[14px] font-[650] text-n5-fg">{name}</span>
  </a>
{/snippet}

{#if people && people.people.length > 0}
  <section class="pt-2 pb-3.5" data-n5-col-people>
    <SectionHead title="n5_nav_people" href={Route.people()} count={people.total} />
    <!-- a computer: a grid of faces, a dozen -->
    <div
      class="flex scrollbar-hidden gap-3.5 overflow-x-auto px-[18px] md:grid md:grid-cols-[repeat(auto-fill,minmax(78px,1fr))] md:gap-x-2.5 md:gap-y-3.5 md:overflow-visible"
    >
      {#each people.people.slice(0, 20) as person, index (person.id)}
        <a
          href={Route.viewPerson(person)}
          class={['w-[66px] shrink-0 text-center md:w-auto', index >= 12 && 'md:hidden']}
        >
          <img
            src={getPeopleThumbnailUrl(person)}
            alt=""
            class="mx-auto mb-[5px] block size-[62px] rounded-full bg-n5-surface object-cover md:size-[66px]"
            loading="lazy"
          />
          <span class="block truncate text-[12.5px] text-n5-fg">{person.name || '\u{A0}'}</span>
        </a>
      {/each}
    </div>
  </section>
{/if}

<section class="pt-2 pb-3.5" data-n5-col-places>
  <SectionHead title="n5_nav_places" href={Route.places()} />
  <!-- a computer: the map as a big dotted card, the places beside it -->
  <div class="hidden grid-cols-[1.6fr_repeat(3,minmax(0,1fr))] grid-rows-[auto_auto] gap-2.5 px-[18px] md:grid">
    <MapCard />
    {#each places.slice(0, 6) as item (item.data.id)}
      <a href={inLibrary(Route.search({ city: item.value }))} class="min-w-0" data-n5-col-place={item.value}>
        <img
          src={getAssetMediaUrl({ id: item.data.id, size: AssetMediaSize.Thumbnail })}
          alt=""
          class="block aspect-4/3 w-full rounded-[10px] bg-n5-surface object-cover"
          loading="lazy"
        />
        <span class="mt-1 block truncate text-[12.5px] font-semibold text-n5-fg">{item.value}</span>
      </a>
    {/each}
  </div>
  <div class="flex scrollbar-hidden gap-2.5 overflow-x-auto px-[18px] md:hidden">
    {@render place(Route.map(), $n5t('n5_nav_map'))}
    {#each places as item (item.data.id)}
      {@render place(
        inLibrary(Route.search({ city: item.value })),
        item.value,
        getAssetMediaUrl({ id: item.data.id, size: AssetMediaSize.Thumbnail }),
      )}
    {/each}
  </div>
</section>
