<script lang="ts">
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { onMount } from 'svelte';
  import { originals } from './original/at-home.svelte.ts';
  import ProjectExports from './project/ProjectExports.svelte';
  import { watchExports } from './project/projects.svelte.ts';
  import SaveToPhotosSheet from './save/SaveToPhotosSheet.svelte';
  import { loadUserSettings } from './settings/user-settings.svelte.ts';
  import EdgeSwipeBack from './shell/EdgeSwipeBack.svelte';
  import { tabBarState } from './shell/tab-bar.svelte.ts';
  import FootageUploads from './upload/FootageUploads.svelte';
  import TabBar from './workbench/TabBar.svelte';

  // n5: what runs and shows over every page: the account settings, the progress of imports (and of exports to edit projects, while that is around),
  // saving to the photo library on an iPhone, and the phone's tab bar. Nothing of it sits in the sidebar itself (they
  // are put on <body>)
  onMount(() => {
    // an export started before this page was opened
    watchExports();
    // the account's mode, theme color and pinned albums (painted from the cache already, see app.html)
    void loadUserSettings();
    // whether this is a computer at home: the viewer shows originals there
    return originals.watch();
  });
</script>

<FootageUploads />
<ProjectExports />
<SaveToPhotosSheet />
<EdgeSwipeBack />
<TabBar
  sink={assetMultiSelectManager.selectionActive}
  hidden={assetMultiSelectManager.selectionActive || assetViewerManager.isViewing || tabBarState.hiddenByPage}
/>
