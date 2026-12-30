<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import FootageColorSettings from '#lib/n5/color/FootageColorSettings.svelte';
  import { n5t } from '#lib/n5/i18n.ts';
  import MigrateFootage from '#lib/n5/migrate/MigrateFootage.svelte';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();
</script>

<UserPageLayout title={data.meta.title}>
  <div class="px-4 py-6 md:px-6">
    {#if data.spaces.length > 0}
      <FootageColorSettings spaces={data.spaces} />
      <!-- moving the footage into the photo library (admins) -->
      {#if authManager.user.isAdmin}
        <MigrateFootage />
      {/if}
    {:else}
      <EmptyPlaceholder text={$n5t('n5_footage_empty')} class="mx-auto mt-10" />
    {/if}
  </div>
</UserPageLayout>
