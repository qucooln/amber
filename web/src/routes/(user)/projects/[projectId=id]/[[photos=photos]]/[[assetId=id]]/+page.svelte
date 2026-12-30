<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import ProjectView from '#lib/n5/project/ProjectView.svelte';
  import { exportsState } from '#lib/n5/project/projects.svelte.ts';
  import { afterNavigate, invalidate } from '$app/navigation';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();

  const reload = () => invalidate('n5:project');

  // while clips are being exported into this project, show each one as it lands
  const finishedHere = $derived(
    (exportsState.data?.items ?? []).filter(
      ({ projectId, status }) => projectId === data.project.id && (status === 'done' || status === 'failed'),
    ).length,
  );
  let seen = 0;
  $effect(() => {
    if (finishedHere !== seen) {
      seen = finishedHere;
      void reload();
    }
  });

  afterNavigate(({ shallow, type }) => {
    if (shallow && type === 'goto') {
      return;
    }
    assetMultiSelectManager.clear();
  });
</script>

<!-- no layout title: the project view has its own heading with the path and buttons -->
<UserPageLayout hideNavbar={assetMultiSelectManager.selectionActive}>
  <ProjectView project={data.project} onReload={reload} />
</UserPageLayout>
