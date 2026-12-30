<script lang="ts">
  import { Icon } from '@immich/ui';
  import { mdiChevronDown, mdiChevronRight, mdiFolderOutline } from '@mdi/js';
  import { SvelteMap } from 'svelte/reactivity';
  import { n5t } from '../i18n.ts';
  import { isSameOrInside, type FolderNode, type FolderTree } from './organize-tree.ts';

  interface Props {
    tree: FolderTree;
    // highlighted; it and the folders on the way to it start open
    current?: string;
    // where to start open instead (the move dialog opens at the folder the clips are in, nothing chosen yet)
    openTo?: string;
    counts?: (path: string) => number | undefined;
    disabled?: (path: string) => boolean;
    onSelect: (path: string) => void;
  }

  // eslint-disable-next-line unicorn/prefer-default-parameters -- see openAt
  let { tree, current, openTo, counts, disabled, onSelect }: Props = $props();

  // not a prop default: those are read once, and the tree has to follow `current` as you move around
  const openAt = $derived(openTo ?? current);

  // folders opened or closed by hand; the others follow `current`
  const toggled = new SvelteMap<string, boolean>();

  const isOpen = (path: string, isRoot: boolean) =>
    toggled.get(path) ?? (isRoot || (openAt !== undefined && isSameOrInside(path, openAt)));

  const toggle = (path: string, isRoot: boolean) => {
    toggled.set(path, !isOpen(path, isRoot));
  };
</script>

{#snippet node(folder: FolderNode, depth: number, isRoot: boolean)}
  {const expanded = $derived(isOpen(folder.path, isRoot))}
  {const count = $derived(counts?.(folder.path))}
  <div class="flex items-center" style:padding-inline-start={depth * 12 + 'px'}>
    {#if folder.children.length > 0}
      <button
        type="button"
        class="flex size-6 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-subtle"
        aria-label={folder.name}
        aria-expanded={expanded}
        onclick={() => toggle(folder.path, isRoot)}
      >
        <Icon icon={expanded ? mdiChevronDown : mdiChevronRight} size="1.1em" aria-hidden />
      </button>
    {:else}
      <span class="size-6 shrink-0"></span>
    {/if}
    <button
      type="button"
      data-n5-folder={folder.path}
      aria-current={current === folder.path ? 'true' : undefined}
      disabled={disabled?.(folder.path)}
      class={[
        'flex min-w-0 flex-1 items-center gap-1.5 rounded-lg p-1.5 text-start text-sm disabled:opacity-40',
        current === folder.path ? 'bg-primary/10 text-primary' : 'hover:bg-subtle',
      ]}
      onclick={() => onSelect(folder.path)}
    >
      <Icon icon={mdiFolderOutline} size="1.1em" class="shrink-0" aria-hidden />
      <span class="min-w-0 flex-1 truncate">{folder.name}</span>
      {#if count}
        <span class="shrink-0 text-xs text-gray-500 tabular-nums">{count}</span>
      {/if}
    </button>
  </div>
  {#if expanded}
    {#each folder.children as child (child.path)}
      {@render node(child, depth + 1, false)}
    {/each}
  {/if}
{/snippet}

<nav aria-label={$n5t('n5_folders')} data-n5-folder-tree>
  {#each tree.roots as root (root.path)}
    {@render node({ name: root.label, path: root.path, children: root.children }, 0, true)}
  {/each}
</nav>
