<script lang="ts">
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { navigating, page } from '$app/state';
  import type { PageData as LibraryData } from '../../../routes/(user)/library/$types';
  import LibraryPage from '../../../routes/(user)/library/+page.svelte';
  import PhotosPage from '../../../routes/(user)/photos/[[assetId=id]]/+page.svelte';
  import KeptTabPage from './KeptTabPage.svelte';
  import { lastTabUrl, placeOf, tabRootOf, type Address } from './kept-tabs.svelte.ts';
  import { TABS, type Tab } from './nav-model.ts';

  // n5: the two tab pages kept (the photos, the collections), as an iPhone app's tabs (kept-tabs.svelte.ts): rendered here, not as the route's page
  // (the layout leaves those out), each once opened and then always, the one of the tab shown visible. A page under a
  // tab (an album, a folder, the settings) is the route's page as before, over its tab's hidden page.

  type Shown = { data: unknown; url: Address };
  // what each tab last showed with, its data and its address (a plain record, kept by the derived below)
  const kept: Partial<Record<Tab, Shown>> = {};
  const current = $derived(tabRootOf(page.route.id));
  const shownWith = $derived.by(() => {
    if (current) {
      kept[current] = { data: page.data, url: page.url };
    }
    return { ...kept };
  });
  // a tab tapped shows at once, before its data comes (it has its own already, refreshed once it does)
  const coming = $derived(tabRootOf(navigating.to?.route.id));
  const active = $derived(coming && shownWith[coming] !== undefined ? coming : current);

  $effect(() => {
    if (current) {
      lastTabUrl[current] = placeOf(page.url);
    }
  });
  // leaving the photos, their selection ends (it is the app's one selection: the page shown next would have it)
  let was: Tab | undefined;
  $effect(() => {
    const now = active;
    if (was === 'photos' && now !== 'photos') {
      assetMultiSelectManager.clear();
    }
    was = now;
  });
</script>

{#each TABS as { tab } (tab)}
  {const shown = $derived(shownWith[tab])}
  {#if shown}
    <KeptTabPage {tab} active={active === tab} url={shown.url}>
      {#if tab === 'photos'}
        <PhotosPage />
      {:else}
        <LibraryPage data={shown.data as LibraryData} />
      {/if}
    </KeptTabPage>
  {/if}
{/each}
