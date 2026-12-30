<script lang="ts">
  import SearchBar from '#lib/components/shared-components/search-bar/SearchBar.svelte';
  import { IconButton } from '@immich/ui';
  import { mdiChevronLeft } from '@mdi/js';
  import { onMount } from 'svelte';
  import { n5t } from '../i18n.ts';

  // n5: the search page's bar (Amber): the search box (upstream's, with its history and filters) and the way out:
  // «cancel» on a phone, a back arrow on a desktop
  let { back }: { back: string } = $props();

  // the search box's filter panel reads the page's search terms once, when it mounts, and the page sets them in its
  // own onMount (after ours): mount the box a moment later, as upstream's ControlAppBar happened to
  let mounted = $state(false);
  onMount(() => (mounted = true));
</script>

<div
  class="fixed inset-x-0 top-0 z-2 box-content flex h-16 items-center gap-2 border-b border-n5-line bg-n5-bg/95 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-xl md:px-5"
  data-n5-search-bar
>
  <IconButton
    class="hidden md:flex"
    href={back}
    icon={mdiChevronLeft}
    shape="round"
    variant="ghost"
    color="secondary"
    aria-label={$n5t('n5_nav_back')}
  />
  <div class="min-w-0 flex-1 md:max-w-2xl">
    {#if mounted}<SearchBar grayTheme={true} />{/if}
  </div>
  <a href={back} class="flex h-11 shrink-0 items-center px-1.5 text-[15px] text-n5-fg md:hidden" data-n5-search-cancel>
    {$n5t('n5_search_cancel')}
  </a>
</div>
