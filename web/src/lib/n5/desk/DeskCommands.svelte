<script lang="ts">
  import { Icon, commandPaletteManager, type ActionItem } from '@immich/ui';
  import { mdiChevronRight } from '@mdi/js';
  import { onMount, tick } from 'svelte';
  import { n5t } from '../i18n.ts';

  let { query, onClose }: { query: string; onClose: () => void } = $props();
  let list: HTMLDivElement;
  // Reuse the enabled actions of the current page. Short Chinese terms (e.g. 地图)
  // need substring matching too, before the upstream fuzzy matcher's 3-character limit.
  onMount(() => {
    commandPaletteManager.loadAllItems();
    return () => commandPaletteManager.queryUpdate('');
  });

  const needle = $derived(query.trim().toLowerCase());
  const rows = $derived.by(() => {
    const candidates = commandPaletteManager.results.flatMap(({ provider, items }) =>
      items.map((action) => ({ action, group: provider.name })),
    );
    if (!needle) {
      return candidates;
    }
    return candidates
      .filter(({ action, group }) => {
        const tags = action.tags?.map((tag) => (typeof tag === 'string' ? tag : tag.value));
        return [action.title, group, tags, action.description, action.text]
          .flat()
          .join(' ')
          .toLowerCase()
          .includes(needle);
      })
      .sort(
        (a, b) =>
          Number(b.action.title.toLowerCase().startsWith(needle)) -
          Number(a.action.title.toLowerCase().startsWith(needle)),
      );
  });
  let cursor = $derived(needle ? 0 : -1);

  const select = (action: ActionItem, event: Event) => {
    if (action.$if && !action.$if()) {
      event.preventDefault();
      return;
    }
    onClose();
    void action.onAction?.({ action, event });
  };

  export function navigate(event: KeyboardEvent) {
    if (rows.length === 0) return;
    if (event.key === 'Enter') {
      if (cursor >= 0 && cursor < rows.length) (list.children[cursor] as HTMLElement)?.click();
      return;
    }
    const down = event.key === 'ArrowDown';
    cursor = cursor < 0 ? (down ? 0 : rows.length - 1) : (cursor + (down ? 1 : -1) + rows.length) % rows.length;
    void tick().then(() => list?.children[cursor]?.scrollIntoView({ block: 'nearest' }));
  }
</script>

<div class="p-2.5" data-n5-desk-commands>
  <div class="flex justify-between gap-2 p-2 text-xs text-n5-muted">
    <span>{$n5t('n5_desk_commands')}</span>
    <span>{$n5t('n5_desk_command_keys')}</span>
  </div>
  <div bind:this={list} class="max-h-[min(52vh,364px)] overflow-y-auto overscroll-contain">
    {#each rows as { action, group }, index (action.id)}
      <svelte:element
        this={'href' in action ? 'a' : 'button'}
        {...'href' in action ? { href: action.href } : { type: 'button' }}
        class="flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 text-start hover:bg-n5-surface-2 aria-current:bg-n5-accent-bg"
        aria-current={cursor === index}
        onclick={(event: MouseEvent) => select(action, event)}
      >
        <Icon icon={action.icon ?? mdiChevronRight} size="16" aria-hidden />
        <span class="min-w-0 flex-1 truncate">{action.title}</span>
        {#if group}<span class="shrink-0 text-xs text-n5-muted">{group}</span>{/if}
      </svelte:element>
    {:else}
      <p class="px-2 py-4 text-n5-muted">{$n5t('n5_search_none')}</p>
    {/each}
  </div>
</div>
