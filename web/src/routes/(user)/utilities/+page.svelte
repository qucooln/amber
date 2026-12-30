<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import type { PageData } from './$types';
  import DeskUtilities from './DeskUtilities.svelte';
  import UtilitiesMenu from './UtilitiesMenu.svelte';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();
</script>

<UserPageLayout title={data.meta.title}>
  {#if mediaQueryManager.maxMd}
    <div class="m-auto w-full max-w-xl">
      <div class="mt-5">
        <UtilitiesMenu />
      </div>
    </div>
  {:else}
    <DeskUtilities />
  {/if}
</UserPageLayout>
