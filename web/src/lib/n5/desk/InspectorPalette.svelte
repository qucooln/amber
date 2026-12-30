<script lang="ts">
  import { Route } from '#lib/route.ts';
  import { locale } from 'svelte-i18n';
  import { n5t } from '../i18n.ts';
  import type { photoTones } from './inspector-stats.ts';

  const {
    tones,
    albumId,
    sample,
  }: {
    tones: ReturnType<typeof photoTones>;
    albumId?: string;
    sample?: string;
  } = $props();
</script>

{#if tones.length > 0}
  <section class="border-t border-n5-line py-3.5" data-n5-ins-tones>
    <h5 class="mb-2 flex items-center justify-between text-[12.5px] font-semibold">
      {$n5t('n5_ins_tones')}
      {#if sample}<small class="text-[11px] font-normal text-n5-muted">{sample}</small>{/if}
    </h5>
    <div class="flex h-[18px] gap-0.5">
      {#each tones as { id, count, color } (id)}
        {const title = $derived($n5t('n5_items', { count: count.toLocaleString($locale ?? undefined) }))}
        <a
          href={albumId ? Route.viewAlbumAsset({ albumId, assetId: id }) : Route.viewAsset({ id })}
          class="min-w-2 rounded-[3px] first:rounded-s-md last:rounded-e-md hover:brightness-110 focus-visible:outline-2"
          style:background-color={color}
          style:flex={count}
          {title}
          aria-label={title}
        ></a>
      {/each}
    </div>
  </section>
{/if}
