<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import { n5t } from '#lib/n5/i18n.ts';
  import ProjectList from '#lib/n5/project/ProjectList.svelte';
  import { newProject } from '#lib/n5/project/project-actions.ts';
  import { projects } from '#lib/n5/project/projects.svelte.ts';
  import { Button } from '@immich/ui';
  import { mdiPlus } from '@mdi/js';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();
</script>

<UserPageLayout title={data.meta.title}>
  {#snippet buttons()}
    <Button size="small" variant="ghost" color="secondary" leadingIcon={mdiPlus} onclick={newProject}>
      {$n5t('n5_new_project')}
    </Button>
  {/snippet}
  <ProjectList list={projects.list ?? data.list} />
</UserPageLayout>
