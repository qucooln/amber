<script lang="ts">
  import type { TreeNode } from '#lib/utils/tree-utils.ts';
  import { Icon } from '@immich/ui';

  // n5: what a tag or a folder holds below it, as soft cards of at
  // least 150px: the icon in amber, the name, how many under it
  interface Props {
    items: TreeNode[];
    icon: string;
    getLink: (path: string) => string;
    count?: (node: TreeNode) => number | undefined;
  }

  let { items, icon, getLink, count }: Props = $props();
</script>

{#if items.length > 0}
  <div class="mb-4 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2" data-n5-tree-cards>
    {#each items as item (item.path)}
      {const n = $derived(count?.(item))}
      <a
        href={getLink(item.path)}
        title={item.value}
        data-sveltekit-reset={false}
        class="flex flex-col gap-1 rounded-xl bg-n5-fg/4.5 p-3 hover:bg-n5-fg/8"
      >
        <Icon {icon} size="22" color={item.color} class="text-n5-accent" aria-hidden />
        <b class="truncate text-[13px] font-semibold">{item.value}</b>
        {#if n !== undefined}
          <small class="text-[11.5px] text-n5-muted tabular-nums">{n.toLocaleString()}</small>
        {/if}
      </a>
    {/each}
  </div>
{/if}
