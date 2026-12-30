<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import FootageRecycle from '#lib/n5/recycle/FootageRecycle.svelte';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();
</script>

<UserPageLayout title={data.meta.title}>
  <FootageRecycle spaces={data.spaces} />
</UserPageLayout>
