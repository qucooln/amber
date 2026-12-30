<script lang="ts">
  import PhotoIcon from '#lib/n5/theme/PhotoIcon.svelte';
  import type { TreeNode } from '#lib/utils/tree-utils.ts';
  import { Icon } from '@immich/ui';
  import { mdiChevronDown, mdiChevronRight } from '@mdi/js';
  import Self from './DeskTree.svelte';

  // n5: the tree beside a tags or folders page, in its own soft panel:
  // rows of 30px, a 15px icon, the name, how many under it; the one shown in the amber of «current». The rows on the
  // way to it are open; the others open with their chevron
  interface Props {
    node: TreeNode;
    active: string;
    icon: string;
    getLink: (path: string) => string;
    folder?: (node: TreeNode) => { name: string; icon: string };
    count?: (node: TreeNode) => number | undefined;
    depth?: number;
  }

  let { node, active, icon, getLink, folder, count, depth = 0 }: Props = $props();

  const onWay = (child: TreeNode) =>
    active === child.path || active.startsWith(child.path === '/' ? '/' : `${child.path}/`);
  // the rows opened or closed by hand
  let toggled = $state<Record<string, boolean>>({});
  const isOpen = (child: TreeNode) => toggled[child.path] ?? onWay(child);

  // Opening a folder from a card, a breadcrumb or browser history also reveals it in the tree.
  $effect.pre(() => {
    if (folder) {
      for (const child of node.children) {
        if (onWay(child)) {
          delete toggled[child.path];
        }
      }
    }
  });
</script>

{#each node.children as child (child.path + (child.color ?? ''))}
  {const on = $derived(active === child.path)}
  {const display = $derived(folder?.(child))}
  {const n = $derived(count?.(child))}
  <a
    href={getLink(child.path)}
    title={display ? child.path : child.value}
    aria-current={on ? 'page' : undefined}
    onclick={(event) => {
      if (display && child.size > 0 && !event.defaultPrevented) {
        toggled[child.path] = true;
      }
    }}
    data-sveltekit-reset={false}
    data-n5-tree-row={child.path}
    class={[
      'flex h-[30px] shrink-0 items-center gap-2 rounded-[7px] pe-2.5 text-[12.5px]',
      on ? 'bg-n5-accent-bg font-[650]' : 'hover:bg-n5-fg/5',
    ]}
    style:padding-inline-start="{(child.size > 0 ? 2 : 22) + depth * 16}px"
  >
    {#if child.size > 0}
      <button
        type="button"
        class="-me-1 flex size-5 items-center justify-center text-n5-faint"
        aria-label={display?.name ?? child.value}
        aria-expanded={isOpen(child)}
        onclick={(event) => {
          event.preventDefault();
          toggled[child.path] = !isOpen(child);
        }}
      >
        <Icon icon={isOpen(child) ? mdiChevronDown : mdiChevronRight} size="14" aria-hidden />
      </button>
    {/if}
    {#if display}
      <PhotoIcon
        icon={display.icon}
        size={16}
        class={on ? 'text-n5-accent-deep dark:text-n5-accent-text' : 'text-n5-muted'}
      />
    {:else}
      <Icon {icon} size="15" color={child.color} class={on ? 'text-n5-accent-text' : 'text-n5-muted'} aria-hidden />
    {/if}
    <span class="min-w-0 flex-1 truncate">{display?.name ?? child.value}</span>
    {#if n !== undefined}
      <small class="text-[11px] text-n5-muted tabular-nums">{n.toLocaleString()}</small>
    {/if}
  </a>
  {#if child.size > 0 && isOpen(child)}
    <Self node={child} {active} {icon} {getLink} {folder} {count} depth={depth + 1} />
  {/if}
{/each}
