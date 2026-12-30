<script lang="ts" module>
  export const headerId = 'user-page-header';
</script>

<script lang="ts">
  import PageHeader from '#lib/n5/shell/PageHeader.svelte';
  import ShellFrame from '#lib/n5/shell/ShellFrame.svelte';
  import { keptTab } from '#lib/n5/shell/kept-tabs.svelte.ts';
  import type { HeaderButtonActionItem } from '#lib/types.ts';
  import { getLinkProps } from '#lib/utils.ts';
  import { Button, ContextMenuButton, HStack, isMenuItemType, type MenuItemType } from '@immich/ui';
  import type { Snippet } from 'svelte';
  import { t } from 'svelte-i18n';

  // n5: the Amber shell (nav-model). The same props as upstream, so the pages using this layout need no
  // change; inside: our sidebar and top bar on a desktop, our page header everywhere (a tab root gets a large title,
  // a page under a tab a way back), the phone's tab bar is mounted once for the whole user area
  interface Props {
    // upstream hid its navigation bar under a selection bar at the top; ours sits at the bottom
    hideNavbar?: boolean;
    title?: string | undefined;
    description?: string | undefined;
    scrollbar?: boolean;
    actions?: Array<HeaderButtonActionItem | MenuItemType>;
    sidebar?: Snippet;
    buttons?: Snippet;
    children?: Snippet;
    // n5: pages with a header of their own (the photos page)
    header?: boolean;
    // n5: the way back for pages deeper than the navigation model knows (PageHeader)
    crumbs?: { href: string; label: string }[];
    // n5: on a phone the content goes to the screen's edges, under the status bar and the tab bar (the photos page:
    // its photos scroll on under iOS's own blur at the top, its title floats; app.html's top strip goes then)
    bleed?: boolean;
    // n5: the title renamed in place on a computer (an album, a folder)
    onRename?: (name: string) => void;
  }

  let {
    hideNavbar: _ = false,
    title = undefined,
    description = undefined,
    scrollbar = true,
    actions = [],
    sidebar,
    buttons,
    children,
    header = true,
    crumbs = undefined,
    bleed = false,
    onRename = undefined,
    ...rest
  }: Props = $props();

  // (a kept tab's page hidden behind another tab does not take the top strip away from it)
  const kept = keptTab();

  const enabledActions = $derived(
    actions
      .filter((action): action is HeaderButtonActionItem => !isMenuItemType(action))
      .filter((action) => action.$if?.() ?? true),
  );

  let scrollbarClass = $derived(scrollbar ? 'immich-scrollbar' : 'scrollbar-hidden');
</script>

{#snippet headerActions()}
  {@render buttons?.()}
  {#if enabledActions.length > 0}
    <div class="hidden md:block">
      <HStack gap={0}>
        {#each enabledActions as action, i (i)}
          <Button
            variant="ghost"
            size="small"
            color={action.color ?? 'secondary'}
            leadingIcon={action.icon}
            {...getLinkProps(action)}
            onclick={(event: MouseEvent) => action.onAction?.({ event, action })}
            title={action.data?.title}
          >
            {action.title}
          </Button>
        {/each}
      </HStack>
    </div>
    <ContextMenuButton aria-label={$t('open')} items={actions} class="md:hidden" />
  {/if}
{/snippet}

<ShellFrame>
  {#if sidebar}
    <!-- a page's own side panel (the tag and folder trees): beside the content, not instead of the sidebar -->
    <div class="hidden md:flex">{@render sidebar()}</div>
  {/if}
  <main class="relative flex min-w-0 flex-1 flex-col">
    {#if header}
      <div id={headerId} tabindex="-1" class="outline-none">
        <PageHeader {title} meta={description} actions={headerActions} {crumbs} {onRename} />
      </div>
    {/if}
    <div
      class={[
        scrollbarClass,
        'relative min-h-0 flex-1 overflow-y-auto p-2 md:pb-2',
        bleed ? 'max-md:-mt-[env(safe-area-inset-top)] max-md:p-0' : 'pb-[calc(3.5rem+env(safe-area-inset-bottom))]',
      ]}
      data-n5-bleed={bleed && (!kept || kept.active) ? '' : undefined}
      {...rest}
    >
      {@render children?.()}
    </div>
  </main>
</ShellFrame>
