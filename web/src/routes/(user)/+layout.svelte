<script lang="ts">
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import N5Panels from '#lib/n5/N5Panels.svelte';
  import TabHost from '#lib/n5/shell/TabHost.svelte';
  import { noteMemoryOrigin, tabRootOf } from '#lib/n5/shell/kept-tabs.svelte.ts';
  import { viewerMotion } from '#lib/n5/viewer/viewer-motion.svelte.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import type { Snippet } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import DragAndDropUploadOverlay from './DragAndDropUploadOverlay.svelte';

  interface Props {
    children?: Snippet;
  }

  let { children }: Props = $props();

  // n5: on a phone (and the home screen app) the tab pages are kept, as an app's tabs (TabHost); decided once, as the
  // app starts (a phone turned sideways is wider than a phone: its pages must not be built again)
  // n5: where a memory was opened from, to close back there (kept-tabs.svelte.ts)
  beforeNavigate(({ from, to }) => noteMemoryOrigin(from, to));

  const keepTabs =
    mediaQueryManager.maxMd ||
    (typeof navigator !== 'undefined' && (navigator as { standalone?: boolean }).standalone === true);

  // $page.data.asset is loaded by route specific +page.ts loaders if that
  // route contains the assetId path.
  $effect.pre(() => {
    if (page.data.asset) {
      assetViewerManager.setAsset(page.data.asset);
    } else {
      assetViewerManager.showAssetViewer(false);
    }
    const asset = page.url.searchParams.get('at');
    assetViewerManager.gridScrollTarget = { at: asset };
  });
</script>

<!-- n5: data-n5-user-area. Under the viewer the page stays laid out and painted (upstream: display: none), so its
     pictures stay decoded, its scroll stays, the viewer can grow out of a thumbnail and fly back into it, and a swipe
     or a drag down shows it at once (lib/n5/viewer/viewer-motion.svelte.ts) -->
<div
  class:n5-under-viewer={assetViewerManager.isViewing && viewerMotion.covered}
  aria-hidden={assetViewerManager.isViewing && viewerMotion.covered ? 'true' : undefined}
  data-n5-user-area
>
  {#if keepTabs}
    <TabHost />
  {/if}
  {#if !keepTabs || !tabRootOf(page.route.id)}
    {@render children?.()}
  {/if}
</div>
<DragAndDropUploadOverlay />
<!-- n5: upload progress, saving to the photo library, the phone's tab bar: over every page of the user area -->
<N5Panels />

<style>
  :root {
    overscroll-behavior: none;
  }
  /* under the viewer the page stays laid out and painted (the viewer covers it): shown again at once by a swipe or a
     drag down, nothing to repaint; out of reach meanwhile */
  .n5-under-viewer {
    pointer-events: none;
  }
  /* n5: the viewer (upstream's, in a portal after the page, with no z-index) is over the page: the photos page's
     floating title and its ruler (z-index 10, 1) stay under it, as everything else of the page */
  :global(body.asset-viewer-open) [data-n5-user-area] {
    isolation: isolate;
  }
</style>
