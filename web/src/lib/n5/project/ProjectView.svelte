<script lang="ts">
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import GalleryViewer from '#lib/components/shared-components/gallery-viewer/GalleryViewer.svelte';
  import AssetSelectControlBar from '#lib/components/timeline/AssetSelectControlBar.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import type { Viewport } from '#lib/managers/timeline-manager/types.ts';
  import PhotoButton from '#lib/n5/theme/PhotoButton.svelte';
  import { getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { Button, IconButton, modalManager, toastManager } from '@immich/ui';
  import { mdiContentCopy, mdiDeleteOutline, mdiFileTree, mdiFolderOutline } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import { n5t, type N5Message } from '../i18n.ts';
  import { marquee } from '../marquee/marquee.ts';
  import { gridMarquee } from '../marquee/select-by-marquee.ts';
  import FolderStructureModal from './FolderStructureModal.svelte';
  import { deleteProjectFiles, projectPath, type ProjectDetail } from './project-api.ts';

  // n5: one edit project — what is in its folder: the copies exported from the photo library, by the day they were shot
  type Props = {
    project: ProjectDetail;
    onReload: () => unknown;
  };

  const { project, onReload }: Props = $props();

  const viewport: Viewport = $state({ width: 0, height: 0 });
  const assets = $derived([...project.assets].sort((a, b) => a.localDateTime.localeCompare(b.localDateTime)));
  const selectByBox = gridMarquee(() => assets);
  const itemByAsset = $derived(
    new Map(project.items.filter((item) => item.assetId !== null).map((item) => [item.assetId as string, item])),
  );
  const gone = $derived(project.items.filter((item) => item.gone).length);

  const size = (bytes: number) => {
    const [value, unit] = getBytesWithUnit(bytes);
    return `${value} ${unit}`;
  };

  const flagOf = (assetId: string): N5Message | undefined => {
    const item = itemByAsset.get(assetId);
    if (!item) {
      return;
    }
    if (item.gone) {
      return 'n5_flag_gone';
    }
    return (
      { queued: 'n5_flag_waiting', copying: 'n5_flag_copying', failed: 'n5_flag_failed', done: undefined } as const
    )[item.status];
  };

  const copyPath = async () => {
    const path = projectPath(project.name);
    try {
      await navigator.clipboard.writeText(path);
      toastManager.success($n5t('n5_path_copied', { path }));
    } catch {
      toastManager.danger($t('errors.unable_to_copy_to_clipboard'));
    }
  };

  const deleteSelected = async () => {
    // what is waiting or being copied cannot be deleted yet
    const paths = assetMultiSelectManager.assets
      .map(({ id }) => itemByAsset.get(id))
      .filter((item) => item !== undefined && item.status !== 'queued' && item.status !== 'copying')
      .map((item) => item!.path);
    if (paths.length === 0) {
      toastManager.warning($n5t('n5_delete_copies_busy'));
      return;
    }
    const confirmed = await modalManager.showDialog({
      title: $n5t('n5_delete_copies'),
      prompt: $n5t('n5_delete_copies_prompt', { count: paths.length }),
      confirmText: $n5t('n5_delete_copies'),
      confirmColor: 'danger',
    });
    if (!confirmed) {
      return;
    }
    try {
      const { deleted } = await deleteProjectFiles(project.id, paths);
      toastManager.success($n5t('n5_deleted_copies', { count: deleted }));
      assetMultiSelectManager.clear();
      await onReload();
    } catch (error) {
      handleError(error, $n5t('n5_project_not_saved'));
    }
  };
</script>

<section class="px-2 md:px-4" data-n5-project-view>
  <div class="flex items-start justify-between gap-2 pt-2 pb-4 md:pt-4">
    <div class="min-w-0">
      <h1 class="truncate text-2xl font-medium text-primary md:text-3xl">{project.name}</h1>
      <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
        {projectPath(project.name)} · {$n5t('n5_project_files', { count: project.files, size: size(project.bytes) })}
      </p>
    </div>
    <div class="flex shrink-0 items-center">
      <IconButton
        shape="round"
        color="secondary"
        variant="ghost"
        aria-label={$n5t('n5_copy_path')}
        title={$n5t('n5_copy_path')}
        icon={mdiContentCopy}
        onclick={copyPath}
      />
      <IconButton
        shape="round"
        color="secondary"
        variant="ghost"
        aria-label={$n5t('n5_folder_structure')}
        title={$n5t('n5_folder_structure')}
        icon={mdiFileTree}
        onclick={() => modalManager.show(FolderStructureModal, { project })}
      />
    </div>
  </div>

  <div class="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-subtle p-4 text-sm" data-n5-project-info>
    <div class="min-w-60 flex-1">
      {#if project.missing}
        <p class="font-medium text-red-600">{$n5t('n5_project_missing', { root: $n5t('n5_projects') })}</p>
      {:else}
        <p>{$n5t('n5_project_info')}</p>
        {#if gone > 0}
          <p class="text-amber-700 dark:text-amber-400">{$n5t('n5_project_gone', { count: gone })}</p>
        {/if}
        {#if project.otherFiles > 0}
          <p class="text-gray-500 dark:text-gray-400">{$n5t('n5_project_others', { count: project.otherFiles })}</p>
        {/if}
      {/if}
    </div>
    <Button size="small" leadingIcon={mdiFolderOutline} onclick={() => goto('/photos')}>{$n5t('n5_go_photos')}</Button>
  </div>

  {#if assets.length > 0}
    <div bind:clientHeight={viewport.height} bind:clientWidth={viewport.width} use:marquee={selectByBox}>
      <GalleryViewer {assets} assetInteraction={assetMultiSelectManager} {viewport} allowDeletion={false} {onReload}>
        {#snippet thumbnailOverlay(asset)}
          {const flag = flagOf(asset.id)}
          {#if flag}
            <span
              data-n5-project-flag={flag}
              class={[
                'pointer-events-none absolute inset-e-1.5 bottom-1.5 rounded-sm px-1.5 py-0.5 text-[11px]/4 font-medium text-white shadow-sm',
                flag === 'n5_flag_failed' || flag === 'n5_flag_gone' ? 'bg-red-600/90' : 'bg-primary/90',
              ]}
            >
              {$n5t(flag)}
            </span>
          {/if}
        {/snippet}
      </GalleryViewer>
    </div>
  {:else}
    <EmptyPlaceholder text={$n5t('n5_project_empty')} class="mx-auto mt-10" />
  {/if}
</section>

<!-- a project holds copies: deleting removes the copy from the folder, never the original in the photo library -->
{#if assetMultiSelectManager.selectionActive}
  <div class="fixed inset-s-0 top-0 z-2 w-full">
    <AssetSelectControlBar>
      <PhotoButton
        aria-label={$n5t('n5_delete_copies')}
        title={$n5t('n5_delete_copies')}
        icon={mdiDeleteOutline}
        onclick={deleteSelected}
      />
    </AssetSelectControlBar>
  </div>
{/if}
