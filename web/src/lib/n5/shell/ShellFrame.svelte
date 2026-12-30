<script lang="ts">
  import { openFileUploadDialog } from '#lib/utils/file-uploader.ts';
  import type { Snippet } from 'svelte';
  import StatusBar from '../desk/StatusBar.svelte';
  import { amberOptions } from '../desk/amber-options.svelte.ts';
  import AppSidebar from './AppSidebar.svelte';
  import StorageLine from './StorageLine.svelte';
  import TopBar from './TopBar.svelte';
  import { sidebarOpen } from './sidebar-open.ts';

  // n5: the Amber frame around a page of the user area: on a desktop the sidebar, the top bar and
  // the status bar along the bottom; on a phone nothing
  // (the tab bar is mounted once for the whole area). UserPageLayout and the pages with a layout of their own (an
  // album) put their content in it
  let { children }: { children: Snippet } = $props();
</script>

<!-- the iPhone's safe areas (viewport-fit=cover in app.html): zero where the system bars do not overlap the page;
     data-n5-page: what moves with the finger in the edge swipe back (edge-swipe.ts) -->
<div
  data-n5-page
  data-n5-paper={amberOptions.paper}
  class="flex h-dvh w-full flex-col overflow-hidden ps-[env(safe-area-inset-left)] pe-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]"
>
  <div class="flex min-h-0 w-full flex-1">
    <div class={['hidden', $sidebarOpen && 'md:flex']}>
      <AppSidebar>
        {#snippet storage()}<StorageLine />{/snippet}
      </AppSidebar>
    </div>
    <div class="flex min-w-0 flex-1 flex-col">
      <TopBar onUploadClick={() => openFileUploadDialog()} />
      <div class="flex min-h-0 flex-1">
        {@render children()}
      </div>
    </div>
  </div>
  <div class="hidden md:block"><StatusBar /></div>
</div>

<style>
  @media (min-width: 48rem) {
    [data-n5-page] :global([data-n5-sidebar]) {
      /* Leave room for the compact level selector and search even after resizing. */
      max-width: max(200px, calc(100dvw - 480px));
    }
    [data-n5-page] {
      --n5-bg: #fefdfb;
      --n5-surface: #f5f4f0;
      --n5-surface-2: #efeee9;
      --n5-fg: #22221f;
      --n5-muted: #716f69;
      --n5-faint: #908e88;
      --n5-line: #e6e4de;
      --n5-radius: 9px;
      --n5-top: 62px;
      --n5-nav-active: var(--n5-accent-deep);
      background: var(--n5-bg);
      color: var(--n5-fg);
    }

    [data-n5-paper='true'] {
      --n5-bg: #fff;
      --n5-surface: #faf8f3;
      --n5-surface-2: #f0eee9;
      --n5-muted: #766e64;
      --n5-fg: #242321;
      --n5-line: #eae6dd;
      --n5-radius: 15px;
      --n5-top: 66px;
    }
  }
</style>
