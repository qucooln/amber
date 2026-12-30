<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import LibraryColorSetting from '#lib/n5/library/LibraryColorSetting.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
</script>

<UserPageLayout title={data.meta.title}>
  <div class="px-2 md:px-5">
    <LibraryColorSetting page />
  </div>
</UserPageLayout>
