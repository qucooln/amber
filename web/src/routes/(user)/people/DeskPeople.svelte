<script lang="ts">
  import { n5t } from '#lib/n5/i18n.ts';
  import { Route } from '#lib/route.ts';
  import type { PersonResponseDto } from '@immich/sdk';
  import { locale } from 'svelte-i18n';
  import PeopleCard from './PeopleCard.svelte';

  // n5: the people page of a computer. Those with a name,
  // then those without, each a round face of 104px, the name (or «name them», faint) and how many photos; a face's
  // menu (rename, hide, merge, favorite) is upstream's PeopleCard. The counts come from GET /api/n5/library/people
  interface Props {
    people: PersonResponseDto[];
    hasNextPage: boolean;
    loadNextPage: () => void;
    onMergePeople: (person: PersonResponseDto) => void;
    counts: Record<string, number> | undefined;
    // the people shown in all (upstream's count, the hidden left out)
    total: number;
  }

  let { people, hasNextPage, loadNextPage, onMergePeople, counts, total }: Props = $props();

  const named = $derived(people.filter(({ name }) => name));
  const unnamed = $derived(people.filter(({ name }) => !name));

  // the next page when the end comes near
  let end = $state<HTMLElement>();
  $effect(() => {
    if (!end || !hasNextPage) {
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(({ isIntersecting }) => isIntersecting)) {
        loadNextPage();
      }
    });
    observer.observe(end);
    return () => observer.disconnect();
  });

  const number = (value: number) => value.toLocaleString($locale ?? undefined);
</script>

{#snippet face(person: PersonResponseDto)}
  <div class="rounded-[14px] px-1 pt-2.5 pb-2 text-center transition-colors hover:bg-n5-fg/4.5" data-n5-face>
    <div class="mx-auto mb-2 size-[104px]">
      <PeopleCard {person} onMergePeople={() => onMergePeople(person)} />
    </div>
    <a href={Route.viewPerson(person, { previousRoute: Route.people() })} class="block" draggable="false">
      <b class={['block truncate text-[13.5px]', person.name ? 'font-[650]' : 'font-medium text-n5-faint']}>
        {person.name || $n5t('n5_people_name_them')}
      </b>
      <small class="block h-4 text-[11.5px] text-n5-muted tabular-nums">
        {#if counts?.[person.id] !== undefined}{$n5t('n5_items', { count: number(counts[person.id]) })}{/if}
      </small>
    </a>
  </div>
{/snippet}

{#snippet section(title: string, list: PersonResponseDto[], count: number)}
  <section class="mt-2 mb-5">
    <div class="mb-3 flex min-h-7 items-center gap-2">
      <h2 class="text-[14.5px] font-bold">{title}</h2>
      <span class="text-xs text-n5-muted tabular-nums">{number(count)}</span>
    </div>
    <div class="grid grid-cols-[repeat(auto-fill,minmax(124px,1fr))] gap-x-3.5 gap-y-[18px]">
      {#each list as person (person.id)}
        {@render face(person)}
      {/each}
    </div>
  </section>
{/snippet}

<div class="px-5 pb-6" data-n5-desk-people>
  {#if named.length > 0}
    {@render section($n5t('n5_people_named'), named, named.length)}
  {/if}
  {#if unnamed.length > 0}
    <!-- (upstream lists the named first: the pages not loaded yet are of the unnamed) -->
    {@render section($n5t('n5_people_unnamed'), unnamed, Math.max(unnamed.length, total - named.length))}
  {/if}
  {#if hasNextPage}
    <div bind:this={end} class="h-px"></div>
  {/if}
</div>
