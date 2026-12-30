<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import SettingsHome from '#lib/n5/settings/SettingsHome.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
</script>

<UserPageLayout title={data.meta.title}>
  <div class="px-2 md:px-5">
    <SettingsHome />
  </div>
</UserPageLayout>
