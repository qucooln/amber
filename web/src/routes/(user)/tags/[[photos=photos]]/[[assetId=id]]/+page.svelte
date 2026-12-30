<script lang="ts">
  import ActionMenuItem from '#lib/components/ActionMenuItem.svelte';
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import TreeBreadcrumbs from '#lib/components/shared-components/tree/TreeBreadcrumbs.svelte';
  import TreeItemThumbnails from '#lib/components/shared-components/tree/TreeItemThumbnails.svelte';
  import AssetSelectControlBar from '#lib/components/timeline/AssetSelectControlBar.svelte';
  import Timeline from '#lib/components/timeline/Timeline.svelte';
  import DeleteAssetsAction from '#lib/components/timeline/actions/DeleteAssetsAction.svelte';
  import DownloadAction from '#lib/components/timeline/actions/DownloadAction.svelte';
  import SelectAllAction from '#lib/components/timeline/actions/SelectAllAction.svelte';
  import SetVisibilityAction from '#lib/components/timeline/actions/SetVisibilityAction.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import DeskTree from '#lib/n5/desk/DeskTree.svelte';
  import DeskTreeCards from '#lib/n5/desk/DeskTreeCards.svelte';
  import { n5t } from '#lib/n5/i18n.ts';
  import PhotoAction from '#lib/n5/theme/PhotoAction.svelte';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { getAllTagsQuery } from '#lib/queries/tag.query.ts';
  import { Route } from '#lib/route.ts';
  import { getAssetBulkActions } from '#lib/services/asset.service.ts';
  import { getTagActions } from '#lib/services/tag.service.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { TreeNode, joinPaths } from '#lib/utils/tree-utils.ts';
  import { CommandPaletteDefaultProvider } from '@immich/ui';
  import { mdiDotsVertical, mdiTag, mdiTagMultiple } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();

  const query = createPreloadedQuery(getAllTagsQuery);
  const tree = $derived(TreeNode.fromTags(query.data));
  const tag = $derived(tree.traverse(data.path));

  let timelineManager = $state<TimelineManager>() as TimelineManager;
  const options = $derived({ deferInit: !tag, tagId: tag?.id });

  const getLink = (path: string) => Route.tags({ path });

  const getChildLink = (child: string) => getLink(joinPaths(tag.path, child));

  const handleSetVisibility = (assetIds: string[]) => {
    timelineManager.removeAssets(assetIds);
    assetMultiSelectManager.clear();
  };

  const { Create, Update, Delete } = $derived(getTagActions($t, tag));
</script>

<UserPageLayout title={data.meta.title} actions={[Create, Update, Delete]}>
  <div class="md:hidden">
    <TreeBreadcrumbs node={tag} icon={mdiTagMultiple} title={$t('tags')} {getLink} />
  </div>

  <section class="mt-2 h-[calc(100%-(--spacing(20)))] immich-scrollbar overflow-auto md:mt-0 md:h-full md:px-5">
    {#if query.data.length === 0}
      <p class="hidden py-24 text-center text-sm text-n5-muted md:block" data-n5-tags-empty>{$n5t('n5_tags_none')}</p>
    {:else}
      <div class="h-full md:grid md:grid-cols-[220px_minmax(0,1fr)] md:items-start md:gap-6">
        <nav class="sticky top-0 hidden flex-col gap-px rounded-xl bg-n5-fg/3 p-1 md:flex" aria-label={$t('tags')}>
          <DeskTree node={tree} active={tag.path} icon={mdiTag} {getLink} />
        </nav>
        <!-- (the timeline scrolls itself: the column is as tall as the page) -->
        <div class="flex h-full min-w-0 flex-col">
          {#if tag.path}
            <div class="mb-3 hidden min-h-7 items-center gap-2 md:flex">
              <h2 class="truncate text-[14.5px] font-bold">#{tag.value}</h2>
              {#if tag.parent?.path}
                <span class="text-xs text-n5-muted">{tag.parent.value}</span>
              {/if}
            </div>
          {/if}
          {#if !tag.hasAssets}
            <div class="hidden md:block">
              <DeskTreeCards items={tag.children} icon={mdiTag} {getLink} />
            </div>
          {/if}
          {#if tag.hasAssets}
            <div class="min-h-0 flex-1">
              <Timeline
                enableRouting={true}
                bind:timelineManager
                {options}
                assetInteraction={assetMultiSelectManager}
                squares
                scrubber={mediaQueryManager.maxMd}
              >
                {#snippet empty()}
                  <TreeItemThumbnails items={tag.children} icon={mdiTag} href={getChildLink} />
                {/snippet}
              </Timeline>
            </div>
          {:else}
            <div class="md:hidden">
              <TreeItemThumbnails items={tag.children} icon={mdiTag} href={getChildLink} />
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </section>
</UserPageLayout>

<section>
  {#if assetMultiSelectManager.selectionActive}
    <div class="fixed inset-s-0 top-0 w-full">
      <AssetSelectControlBar>
        {const Actions = $derived(getAssetBulkActions($t))}
        <CommandPaletteDefaultProvider name={$t('assets')} actions={Object.values(Actions)} />
        <PhotoAction action={Actions.CreateSharedLink} />
        <SelectAllAction {timelineManager} assetInteraction={assetMultiSelectManager} />
        <PhotoAction action={Actions.AddToAlbum} />
        <PhotoAction action={Actions.Favorite} />
        <PhotoAction action={Actions.Unfavorite} />
        <ButtonContextMenu icon={mdiDotsVertical} title={$t('menu')}>
          <DownloadAction menuItem />
          <ActionMenuItem action={Actions.ChangeDate} />
          <ActionMenuItem action={Actions.ChangeDescription} />
          <ActionMenuItem action={Actions.ChangeLocation} />
          <ActionMenuItem action={Actions.Archive} />
          <ActionMenuItem action={Actions.Unarchive} />
          <ActionMenuItem action={Actions.Tag} />
          <DeleteAssetsAction
            menuItem
            onAssetDelete={(assetIds) => timelineManager.removeAssets(assetIds)}
            onUndoDelete={(assets) => timelineManager.upsertAssets(assets)}
          />
          <SetVisibilityAction menuItem onVisibilitySet={handleSetVisibility} />
        </ButtonContextMenu>
      </AssetSelectControlBar>
    </div>
  {/if}
</section>
