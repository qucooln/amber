<script lang="ts">
  import UserAvatar from '#lib/components/shared-components/UserAvatar.svelte';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import AmberGuideModal from '#lib/modals/AmberGuideModal.svelte';
  import DeskIcon from '#lib/n5/theme/DeskIcon.svelte';
  import { Route } from '#lib/route.ts';
  import { createAlbumAndRedirect } from '#lib/utils/album-utils.ts';
  import { modalManager } from '@immich/ui';
  import {
    mdiAccountMultipleOutline,
    mdiArchiveOutline,
    mdiCheck,
    mdiClockOutline,
    mdiCogOutline,
    mdiContentCopy,
    mdiDeleteOutline,
    mdiDockLeft,
    mdiFileUploadOutline,
    mdiFilmstripBoxMultiple,
    mdiFolderOutline,
    mdiHeartOutline,
    mdiHelpCircleOutline,
    mdiImageAlbum,
    mdiImageMultipleOutline,
    mdiLinkVariant,
    mdiLockOutline,
    mdiMapMarkerOutline,
    mdiMapOutline,
    mdiPlus,
    mdiSd,
    mdiStarOutline,
    mdiSwapVertical,
    mdiTagOutline,
    mdiToolboxOutline,
  } from '@mdi/js';
  import { onMount, tick, type Snippet } from 'svelte';
  import { t } from 'svelte-i18n';
  import { persisted } from 'svelte-persisted-store';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import AlbumTree from '../AlbumTree.svelte';
  import AmberMark from '../brand/AmberMark.svelte';
  import DeskContextMenu from '../desk/DeskContextMenu.svelte';
  import LensBar from '../desk/LensBar.svelte';
  import { startPhotoDrag } from '../desk/photo-drag.ts';
  import { n5t, type N5Message } from '../i18n.ts';
  import { lensBar } from '../lens/lens-bar.svelte.ts';
  import { loadProjects, projects } from '../project/projects.svelte.ts';
  import { userSettings } from '../settings/user-settings.svelte.ts';
  import { sidebarAlbums } from '../sidebar-albums.svelte';
  import { desktopKey } from './desktop-key.ts';
  import { loadSidebarCounts, sharedAlbumCount, sidebarCounts } from './sidebar-counts.svelte.ts';
  import { sidebarOpen } from './sidebar-open.ts';

  // Photos offers two views of this sidebar. Other pages keep the directory and album tree visible.
  interface Props {
    // the storage line under the account (a query: left out of unit tests)
    storage?: Snippet;
  }

  let { storage }: Props = $props();

  // count: the number beside the row (sidebar-counts); match: a row that is a filtered photos
  // page rather than a page of its own (favorites)
  type Item = {
    href: string;
    label: N5Message;
    icon: string;
    count?: () => number | undefined;
    match?: () => boolean;
  };
  const photos: Item = {
    href: Route.photos(),
    label: 'n5_nav_photos',
    icon: mdiImageMultipleOutline,
    count: () => sidebarCounts.photos,
  };
  // the new photos page has favorites as a lens of its own (?mark=fav); upstream's photos page does not read it, so
  // with that one favorites stay upstream's page
  const FAVORITES = $derived<Item>(
    userSettings.value.lensPhotos
      ? {
          href: `${Route.photos()}?mark=fav`,
          label: 'n5_nav_favorites',
          icon: mdiHeartOutline,
          count: () => sidebarCounts.favorites,
          // on the photos page looking at the favorites lens
          match: () => path === Route.photos() && page.url.searchParams.getAll('mark').includes('fav'),
        }
      : {
          href: Route.favorites(),
          label: 'n5_nav_favorites',
          icon: mdiHeartOutline,
          count: () => sidebarCounts.favorites,
        },
  );
  const GROUPS: Array<{ title: N5Message; items: Item[] }> = [
    {
      title: 'n5_col_edit',
      items: [
        { href: '/import', label: 'n5_nav_import', icon: mdiSd },
        {
          href: '/projects',
          label: 'n5_nav_projects',
          icon: mdiFilmstripBoxMultiple,
          count: () => projects.list?.length,
        },
      ],
    },
    {
      title: 'n5_library_shared',
      items: [
        {
          href: Route.sharing(),
          label: 'n5_col_shared_albums',
          icon: mdiImageAlbum,
          count: () => sharedAlbumCount(sidebarAlbums.albums),
        },
        {
          href: Route.sharedLinks(),
          label: 'n5_nav_shared_links',
          icon: mdiLinkVariant,
          count: () => sidebarCounts.links,
        },
      ],
    },
  ];
  // n5: the memories first in the directory, with how many there are today (on the photos page the
  // first of them is at the top of the photos; never in the inspector on the right, which is the screen's details)
  const MEMORIES: Item = {
    href: Route.memories(),
    label: 'n5_nav_memories',
    icon: mdiStarOutline,
    count: () => sidebarCounts.memories || undefined,
  };
  const BROWSE: Item[] = [
    { href: Route.recentlyAdded(), label: 'n5_nav_recently_added', icon: mdiClockOutline },
    {
      href: Route.people(),
      label: 'n5_nav_people',
      icon: mdiAccountMultipleOutline,
      count: () => sidebarCounts.people,
    },
    { href: Route.places(), label: 'n5_nav_places', icon: mdiMapMarkerOutline },
    { href: Route.map(), label: 'n5_nav_map', icon: mdiMapOutline },
    { href: Route.tags(), label: 'n5_nav_tags', icon: mdiTagOutline, count: () => sidebarCounts.tags },
  ];
  const MORE: Item[] = [
    { href: Route.folders(), label: 'n5_nav_folders', icon: mdiFolderOutline },
    { href: Route.duplicatesUtility(), label: 'n5_nav_duplicates', icon: mdiContentCopy },
    { href: Route.largeFileUtility(), label: 'n5_nav_large_files', icon: mdiFileUploadOutline },
    { href: Route.archive(), label: 'n5_nav_archive', icon: mdiArchiveOutline, count: () => sidebarCounts.archive },
    { href: Route.locked(), label: 'n5_nav_locked', icon: mdiLockOutline },
    { href: Route.trash(), label: 'n5_nav_trash', icon: mdiDeleteOutline, count: () => sidebarCounts.trash },
    { href: Route.utilities(), label: 'n5_nav_utilities', icon: mdiToolboxOutline },
  ];

  // the album tree's reorder switch, on the «albums» row
  let reordering = $state(false);

  // the width, dragged by the right edge (or the arrow keys on it), kept on this computer; a double click resets it
  const MIN_WIDTH = 200;
  const MAX_WIDTH = 480;
  const DEFAULT_WIDTH = 248;
  const width = persisted('n5-sidebar-width', DEFAULT_WIDTH, {});
  const clampWidth = (value: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(value)));
  let aside = $state<HTMLElement>();
  let resizing = $state(false);

  const startResize = (event: PointerEvent) => {
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    resizing = true;
    document.body.style.userSelect = 'none';
  };
  const resize = (event: PointerEvent) => {
    if (resizing && aside) {
      width.set(clampWidth(event.clientX - aside.getBoundingClientRect().left));
    }
  };
  const stopResize = () => {
    resizing = false;
    document.body.style.userSelect = '';
  };
  const resizeByKey = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0;
    if (step !== 0) {
      event.preventDefault();
      width.set(clampWidth($width + step));
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      width.set(event.key === 'Home' ? MIN_WIDTH : MAX_WIDTH);
    }
  };

  const path = $derived(page.url.pathname);
  const isCurrent = (href: string) => path === href || path.startsWith(`${href}/`);
  // the utilities page itself, not one of its tools (which have rows of their own)
  const isCurrentItem = (href: string) => (href === Route.utilities() ? path === href : isCurrent(href));
  // the photos' lenses (years, places, cameras: the distributions and their bars) stay in the left sidebar while the
  // photos page offers its levels (do not move them away). They and the directory are two jobs (what
  // to look through, where to go), not one column to scroll through: on the photos page a switch under «photos»
  // shows one or the other, the directory first, the choice kept on this computer; every other page has the directory.
  const lensPage = $derived(path === Route.photos() && lensBar.goTo !== undefined);
  type Mode = 'lenses' | 'directory';
  const photosMode = persisted<Mode>('n5-sidebar-photos-mode', 'directory', {});
  const showLenses = $derived(lensPage && $photosMode !== 'directory');
  const MODES: { key: Mode; label: N5Message }[] = [
    { key: 'directory', label: 'n5_sidebar_directory' },
    { key: 'lenses', label: 'n5_sidebar_lenses' },
  ];

  // a computer's navigation is taller than the window: keep the page you are on in sight
  let scroller = $state<HTMLElement>();
  const switchMode = (mode: Mode) => {
    if ($photosMode !== mode) {
      photosMode.set(mode);
      scroller?.scrollTo({ top: 0 });
    }
  };

  $effect(() => {
    const element = scroller;
    if (path === Route.photos()) {
      element?.scrollTo({ top: 0 });
      return;
    }
    void tick().then(() => {
      // the album chosen is under its heading, both marked: the last one is the row to bring into sight
      const current = element?.querySelectorAll<HTMLElement>('[aria-current="page"]');
      current?.[current.length - 1]?.scrollIntoView({ block: 'nearest' });
    });
  });

  onMount(() => {
    loadSidebarCounts(true);
    if (!projects.list) {
      void loadProjects().catch(() => {});
    }
    // photos dragged out of a grid onto «favorites» or an album here
    return startPhotoDrag();
  });
  // again as the pages change (at most once a minute)
  $effect(() => {
    void path;
    loadSidebarCounts();
  });

  // The sidebar stays mounted when collapsed, so its shortcuts can bring it back.
  const onKey = (event: KeyboardEvent) => {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      !(event.target instanceof HTMLElement) ||
      event.target.closest('input, textarea, select, [contenteditable]') ||
      !desktopKey(event)
    ) {
      return;
    }
    if (event.altKey && event.code === 'KeyS' && matchMedia('(min-width: 48rem)').matches) {
      event.preventDefault();
      if (!event.repeat) sidebarOpen.set(!$sidebarOpen);
      return;
    }
    if (event.altKey || (event.key !== '1' && event.key !== '2')) return;
    const href = event.key === '1' ? Route.photos() : Route.albums();
    if (!isCurrent(href) || path !== href) {
      event.preventDefault();
      void goto(href);
    }
  };
</script>

<svelte:window onkeydown={onKey} />
<!-- the right-click menu of photos and cards (a computer: the sidebar is there) -->
<DeskContextMenu />

{#snippet item({ href, label, icon, count, match }: Item)}
  <a
    data-n5-nav
    {href}
    aria-current={(match?.() ?? isCurrentItem(href)) ? 'page' : undefined}
    class={[
      'flex h-[33px] shrink-0 items-center gap-2.5 rounded-(--n5-radius) px-3 text-[13px]',
      (match?.() ?? isCurrentItem(href))
        ? 'bg-n5-accent-bg font-semibold text-(--n5-nav-active)'
        : 'text-n5-fg hover:bg-n5-fg/5',
    ]}
  >
    <DeskIcon {icon} size="17" class={(match?.() ?? isCurrentItem(href)) ? '' : 'text-n5-muted'} />
    <span class="min-w-0 flex-1 truncate">{$n5t(label)}</span>
    {#if count?.() !== undefined}
      <span class="text-[11.5px] text-n5-muted tabular-nums" data-n5-nav-count>{count()!.toLocaleString()}</span>
    {/if}
  </a>
{/snippet}

{#snippet primary({ href, label, icon, count }: Item, key: string)}
  <a
    data-n5-nav
    data-n5-primary={key}
    {href}
    aria-current={isCurrentItem(href) ? 'page' : undefined}
    class={[
      'flex h-9 shrink-0 items-center gap-2.5 rounded-(--n5-radius) px-3 text-[13.5px] font-semibold',
      isCurrentItem(href)
        ? 'bg-n5-accent-bg text-(--n5-nav-active)'
        : 'text-n5-fg/70 hover:bg-n5-fg/5 hover:text-n5-fg',
    ]}
  >
    <DeskIcon {icon} size="18" class={isCurrentItem(href) ? 'text-n5-accent' : ''} />
    <span class="truncate">{$n5t(label)}</span>
    {#if count?.() !== undefined}
      <span class="ms-auto text-[11.5px] font-normal tabular-nums" data-n5-nav-count>{count()!.toLocaleString()}</span>
    {/if}
  </a>
{/snippet}

{#snippet photosEntry()}
  <div class="mb-1 flex shrink-0 flex-col" data-n5-primary-pair>
    {@render primary(photos, '1')}
  </div>
{/snippet}

{#snippet heading(title: N5Message)}
  <div class="px-3 pt-4 pb-1.5 text-[11.5px] tracking-[3px] text-n5-muted">{$n5t(title)}</div>
{/snippet}

<aside
  bind:this={aside}
  data-n5-sidebar
  data-testid="sidebar-parent"
  class="relative flex h-full shrink-0 flex-col gap-px border-e border-n5-line bg-n5-surface px-2.5"
  style:width="{clampWidth($width)}px"
>
  <!-- A focusable ARIA window separator supports both drag and keyboard resizing. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    data-n5-sidebar-resize
    role="separator"
    tabindex="0"
    aria-orientation="vertical"
    aria-label={$n5t('n5_sidebar_resize')}
    aria-valuemin={MIN_WIDTH}
    aria-valuemax={MAX_WIDTH}
    aria-valuenow={clampWidth($width)}
    class={[
      'group/resize absolute inset-y-0 -inset-e-1.5 z-10 flex w-3 cursor-col-resize touch-none justify-center outline-none',
    ]}
    onpointerdown={startResize}
    onpointermove={resize}
    onpointerup={stopResize}
    onpointercancel={stopResize}
    onkeydown={resizeByKey}
    ondblclick={() => width.set(DEFAULT_WIDTH)}
  >
    <span
      class={[
        'h-full w-0.5 transition-colors group-hover/resize:bg-n5-fg/25 group-focus-visible/resize:bg-n5-fg/40',
        resizing && 'bg-n5-fg/40',
      ]}
    ></span>
  </div>
  <div class="flex h-(--n5-top) shrink-0 items-center justify-between px-2">
    <a href="/photos" class="flex items-center gap-2.5 text-[21px] font-semibold tracking-tight">
      <AmberMark size={32} />Amber
    </a>
    <button
      type="button"
      class="grid size-8 place-items-center rounded-lg text-n5-muted hover:bg-n5-fg/5 hover:text-n5-fg"
      data-n5-sidebar-hide
      aria-label={$n5t('n5_sidebar_hide')}
      title="{$n5t('n5_sidebar_hide')}  Alt + S"
      onclick={() => sidebarOpen.set(false)}
    >
      <DeskIcon icon={mdiDockLeft} size="18" />
    </button>
  </div>
  {#if lensPage}
    {@render photosEntry()}
    <div
      role="radiogroup"
      aria-label={$n5t('n5_sidebar_mode')}
      class="my-1.5 grid shrink-0 grid-cols-2 gap-0.5 rounded-(--n5-radius) bg-n5-fg/6 p-[3px]"
      data-n5-sidebar-mode
    >
      {#each MODES as mode (mode.key)}
        {const on = $derived((mode.key === 'lenses') === showLenses)}
        <button
          type="button"
          role="radio"
          aria-checked={on}
          data-n5-sidebar-mode-option={mode.key}
          class={[
            'h-[26px] rounded-[calc(var(--n5-radius)-2px)] text-[12px] transition-colors',
            on ? 'bg-n5-bg font-semibold text-n5-fg shadow-sm' : 'text-n5-muted hover:text-n5-fg',
          ]}
          onclick={() => switchMode(mode.key)}
        >
          {$n5t(mode.label)}
        </button>
      {/each}
    </div>
  {/if}
  <div
    bind:this={scroller}
    data-n5-sidebar-scroll
    class="flex min-h-0 min-w-0 flex-1 immich-scrollbar flex-col gap-px overflow-x-hidden overflow-y-auto pb-3"
  >
    {#if !lensPage}
      {@render photosEntry()}
    {/if}
    {#if showLenses}
      <div class="shrink-0" data-n5-sidebar-lenses><LensBar /></div>
    {:else}
      {@render item(MEMORIES)}
      <div data-n5-drop="favorites" class="shrink-0 rounded-md">{@render item(FAVORITES)}</div>
      {#each BROWSE as entry (entry.href)}
        {@render item(entry)}
      {/each}
      <!-- The album list remains a drop target and can be reordered independently. -->
      <div class="flex shrink-0 items-center gap-1 ps-3 pe-1 pt-3 pb-1">
        <span class="flex-1 text-[11.5px] tracking-[2px] text-n5-muted">{$n5t('n5_nav_albums')}</span>
        <button
          type="button"
          data-n5-reorder
          class={[
            'flex h-6 items-center gap-1 rounded-md px-1.5 text-[11.5px]',
            reordering ? 'bg-n5-fg text-n5-bg' : 'text-n5-muted hover:bg-n5-fg/7 hover:text-n5-fg',
          ]}
          title={reordering ? $n5t('n5_done') : $n5t('n5_reorder')}
          onclick={() => (reordering = !reordering)}
        >
          <DeskIcon icon={reordering ? mdiCheck : mdiSwapVertical} size="1.1em" />
          {#if reordering}{$n5t('n5_done')}{/if}
        </button>
        <button
          type="button"
          data-n5-sidebar-new-album
          class="grid size-6 place-items-center rounded-md text-n5-muted hover:bg-n5-fg/7 hover:text-n5-fg"
          title={$n5t('n5_new_album')}
          aria-label={$n5t('n5_new_album')}
          onclick={() => createAlbumAndRedirect()}
        >
          <DeskIcon icon={mdiPlus} size="1.1em" />
        </button>
      </div>
      <a
        data-n5-nav
        href={Route.albums()}
        aria-current={isCurrentItem(Route.albums()) ? 'page' : undefined}
        class="flex h-[33px] shrink-0 items-center gap-2 rounded-(--n5-radius) ps-[30px] pe-3 text-[13px] hover:bg-n5-fg/5 aria-[current=page]:bg-n5-accent-bg aria-[current=page]:text-(--n5-nav-active)"
      >
        <DeskIcon name="image" icon={mdiImageAlbum} size="20" class="text-n5-muted" />
        <span class="min-w-0 flex-1 truncate">{$t('all_albums')}</span>
        {#if sidebarAlbums.albums}
          <span class="text-[11.5px] text-n5-muted tabular-nums">{sidebarAlbums.albums.length.toLocaleString()}</span>
        {/if}
      </a>
      <!-- no scroller of its own inside the sidebar's: the folders fold instead -->
      <div class="shrink-0 text-[13px]">
        <AlbumTree bind:reordering ownSwitch={false} />
      </div>
      {#each GROUPS as group (group.title)}
        {@render heading(group.title)}
        {#each group.items as entry (entry.href)}
          {@render item(entry)}
        {/each}
      {/each}
      {@render heading('n5_col_more')}
      {#each MORE as entry (entry.href)}
        {@render item(entry)}
      {/each}
    {/if}
  </div>
  <div class="flex shrink-0 items-center border-t border-n5-line py-1.5" data-n5-sidebar-footer>
    {#if authManager.authenticated}
      <a
        href="/settings"
        class="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1 ps-1.5 pe-0.5 text-[13px] hover:bg-n5-fg/5"
        title="{authManager.user.name} · {$n5t('n5_col_account')}"
      >
        <UserAvatar user={authManager.user} size="sm" noTitle />
        <span class="@container/account min-w-0 flex-1">
          <span class="block truncate font-medium">{authManager.user.name}</span>
          {@render storage?.()}
        </span>
      </a>
    {/if}
    <button
      type="button"
      data-n5-guide-open
      title={$n5t('n5_guide')}
      aria-label={$n5t('n5_guide')}
      class="ms-auto grid size-7.5 shrink-0 place-items-center rounded-lg text-n5-muted hover:bg-n5-fg/5 hover:text-n5-fg"
      onclick={() => modalManager.show(AmberGuideModal, {})}
    >
      <DeskIcon icon={mdiHelpCircleOutline} size="17" />
    </button>
    <a
      href="/settings"
      data-n5-account
      title={$n5t('n5_nav_settings')}
      aria-label={$n5t('n5_nav_settings')}
      class="grid size-7.5 shrink-0 place-items-center rounded-lg text-n5-muted hover:bg-n5-fg/5 hover:text-n5-fg"
    >
      <DeskIcon icon={mdiCogOutline} size="19" />
    </a>
  </div>
</aside>
