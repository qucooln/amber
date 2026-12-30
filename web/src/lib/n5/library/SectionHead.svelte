<script lang="ts">
  import { Icon } from '@immich/ui';
  import { mdiChevronRight } from '@mdi/js';
  import { locale } from 'svelte-i18n';
  import { n5t, type N5Message } from '../i18n.ts';

  // n5: a section's heading on the collections tab: small and muted, with "All N"
  // on the right when the section has its own page
  let { title, href, count }: { title: N5Message; href?: string; count?: number } = $props();
</script>

<h2
  class="flex items-center justify-between px-[18px] pb-2 text-[13px] font-[650] tracking-[0.02em] text-n5-muted md:pb-3 md:text-[14.5px] md:font-bold md:tracking-normal md:text-n5-fg"
>
  {$n5t(title)}
  {#if href}
    <a {href} class="-my-2 flex items-center gap-px py-2 text-[13px] font-medium text-n5-accent-text">
      {$n5t('n5_explore_all')}{#if count !== undefined}&nbsp;<span class="tabular-nums">
          {count.toLocaleString($locale ?? undefined)}
        </span>{/if}
      <Icon icon={mdiChevronRight} size="15" aria-hidden />
    </a>
  {/if}
</h2>
