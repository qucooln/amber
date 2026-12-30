<script lang="ts">
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import type { Snippet } from 'svelte';
  import { page } from '$app/state';
  import { n5t } from '../i18n.ts';
  import BackLinks from './BackLinks.svelte';
  import { keptTab } from './kept-tabs.svelte.ts';
  import { navEntry } from './nav-model.ts';

  // n5: the one page header of the user area (Amber). A tab root: a large title, what it holds, up to two actions.
  // A page under a tab: on a phone «‹ parent» to go back, on a desktop the breadcrumb, then the title. Where a page
  // belongs comes from the navigation model; a page can name itself (an album, a person)
  interface Props {
    title?: string;
    meta?: string;
    actions?: Snippet;
    // a row under the title (a page's own buttons)
    extra?: Snippet;
    // the way down from the tab root, for pages deeper than the navigation model knows (a folder in a folder)
    crumbs?: { href: string; label: string }[];
    // n5: an album's or a folder's title is renamed by clicking it (a computer)
    onRename?: (name: string) => void;
  }

  let { title, meta, actions, extra, crumbs: ownCrumbs, onRename }: Props = $props();

  // (a kept tab's page reads the address it last showed with: hidden, the address is another page's)
  const kept = keptTab();
  const url = $derived(kept?.url ?? page.url);
  const entry = $derived(navEntry(url.pathname, url.search));
  const child = $derived(entry?.level === 'child');
  // the way down from the tab root, the nearest parent last
  const crumbs = $derived.by(() => {
    if (ownCrumbs) {
      return ownCrumbs;
    }
    const chain: { href: string; label: string }[] = [];
    let parent = entry?.level === 'child' ? entry.parent : undefined;
    while (parent) {
      // a computer has no «collections» tab: its pages are the roots
      if (!mediaQueryManager.maxMd && parent.href === '/library') {
        break;
      }
      chain.unshift({ href: parent.href, label: $n5t(parent.label) });
      const up = navEntry(parent.href);
      parent = up?.level === 'child' ? up.parent : undefined;
    }
    return chain;
  });
  const back = $derived(crumbs.at(-1));
  const heading = $derived(title ?? (entry ? $n5t(entry.title) : ''));

  // renaming in place: Enter or leaving the title keeps it, Escape puts it back
  const commit = (event: Event) => {
    const element = event.currentTarget as HTMLElement;
    const name = (element.textContent ?? '').trim();
    if (name && name !== heading) {
      onRename?.(name);
    } else {
      element.textContent = heading;
    }
  };
  const renameKey = (event: KeyboardEvent) => {
    const element = event.currentTarget as HTMLElement;
    if (event.key === 'Enter') {
      event.preventDefault();
      element.blur();
    } else if (event.key === 'Escape') {
      element.textContent = heading;
      element.blur();
    }
  };
</script>

<header data-n5-page-header class="shrink-0 px-4 pb-2 md:px-7 md:pt-5 md:pb-3">
  {#if child && back}
    <BackLinks {crumbs} current={heading} />
  {/if}
  <div class="flex min-h-11 items-center gap-3">
    {#if onRename}
      <h1
        class="-ms-0.5 min-w-0 truncate rounded-md px-0.5 text-2xl font-semibold tracking-tight outline-none md:font-bold md:hover:shadow-[inset_0_0_0_1px_var(--color-n5-line)] md:focus:shadow-[inset_0_0_0_1.5px_var(--color-n5-accent)]"
        contenteditable="plaintext-only"
        spellcheck="false"
        title={$n5t('n5_click_to_rename')}
        onblur={commit}
        onkeydown={renameKey}
        data-n5-title-edit
      >
        {heading}
      </h1>
    {:else}
      <h1
        class={[
          'min-w-0 truncate font-semibold tracking-tight md:text-2xl md:font-bold',
          child ? 'text-2xl' : 'text-[28px]',
        ]}
      >
        {heading}
      </h1>
    {/if}
    {#if meta}
      <span
        data-n5-header-meta
        class="min-w-0 shrink truncate font-mono text-[11.5px] text-n5-muted tabular-nums md:pt-1 md:font-sans md:text-[12.5px] md:text-n5-fg/70"
      >
        {meta}
      </span>
    {/if}
    {#if actions}
      <div class="ms-auto flex shrink-0 items-center gap-1">{@render actions()}</div>
    {/if}
  </div>
  {#if extra}
    <div class="flex flex-wrap items-center gap-2 pt-3">{@render extra()}</div>
  {/if}
</header>
