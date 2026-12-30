<script lang="ts">
  import { clickOutside } from '#lib/actions/click-outside.ts';
  import NotificationPanel from '#lib/components/shared-components/navigation-bar/NotificationPanel.svelte';
  import DeskIcon from '#lib/n5/theme/DeskIcon.svelte';
  import { getNotificationsQuery } from '#lib/queries/notification.query.ts';
  import { getGlobalActions } from '#lib/services/app.service.ts';
  import { ActionButton, IconButton } from '@immich/ui';
  import { mdiBellBadge, mdiBellOutline, mdiDockLeft, mdiDockRight } from '@mdi/js';
  import { createQuery } from '@tanstack/svelte-query';
  import { t } from 'svelte-i18n';
  import { page } from '$app/state';
  import UploadMenu from '../UploadMenu.svelte';
  import DeskSearch from '../desk/DeskSearch.svelte';
  import FocalSegments from '../desk/FocalSegments.svelte';
  import { inspectorOpen } from '../desk/inspector-state.ts';
  import { n5t } from '../i18n.ts';
  import { lensBar } from '../lens/lens-bar.svelte.ts';
  import AppearanceMenu from './AppearanceMenu.svelte';
  import { sidebarOpen } from './sidebar-open.ts';

  // n5: the desktop top bar (Amber): on the photos page the focal lengths, the
  // search always there, notifications, and the one primary action, import (upload files or a memory card). The brand
  // and the account live in the sidebar
  interface Props {
    onUploadClick?: () => void;
  }

  let { onUploadClick }: Props = $props();

  const hasInspector = $derived(!!lensBar.goTo || !!page.params.albumId);
  const query = createQuery(getNotificationsQuery);
  const unread = $derived(query.data?.length ?? 0);
  let showNotifications = $state(false);
  const { Cast } = $derived(getGlobalActions($t));
</script>

<header data-n5-topbar class="hidden h-(--n5-top) shrink-0 items-center gap-3 border-b border-n5-line px-4 md:flex">
  {#if !$sidebarOpen}
    <button
      type="button"
      class="grid size-8 shrink-0 place-items-center rounded-lg text-n5-muted hover:bg-n5-fg/5 hover:text-n5-fg"
      data-n5-sidebar-show
      aria-label={$n5t('n5_sidebar_show')}
      title="{$n5t('n5_sidebar_show')}  Alt + S"
      onclick={() => sidebarOpen.set(true)}
    >
      <DeskIcon name="panel-left-open" icon={mdiDockLeft} size="18" />
    </button>
  {/if}
  <div class="levels shrink-0"><FocalSegments /></div>
  <div class="max-w-[720px] min-w-0 flex-1"><DeskSearch /></div>
  <div class="actions ms-auto flex shrink-0 items-center gap-1.5">
    <AppearanceMenu />
    <ActionButton action={Cast} />
    <div
      class="relative"
      {@attach clickOutside({
        onOutclick: () => (showNotifications = false),
        onEscape: () => (showNotifications = false),
      })}
    >
      <IconButton
        shape="round"
        color="secondary"
        variant="ghost"
        size="medium"
        icon={unread > 0 ? mdiBellBadge : mdiBellOutline}
        onclick={() => (showNotifications = !showNotifications)}
        data-n5-notifications
        data-unread={unread > 0}
        aria-label={$t('notifications')}
      />
      {#if showNotifications}
        <NotificationPanel />
      {/if}
    </div>
    {#if onUploadClick}
      <UploadMenu {onUploadClick} />
    {/if}
    {#if hasInspector}
      <span class="mx-1 h-5 border-e border-n5-line"></span>
      <button
        type="button"
        class="grid size-8 shrink-0 place-items-center rounded-(--n5-radius) text-n5-muted hover:bg-n5-fg/5 hover:text-n5-fg aria-expanded:bg-n5-accent-bg aria-expanded:text-(--n5-nav-active)"
        data-n5-inspector-toggle
        aria-label={$n5t($inspectorOpen ? 'n5_ins_fold' : 'n5_ins_unfold')}
        title={$n5t($inspectorOpen ? 'n5_ins_fold' : 'n5_ins_unfold')}
        aria-expanded={$inspectorOpen}
        onclick={() => inspectorOpen.set(!$inspectorOpen)}
      >
        <DeskIcon icon={mdiDockRight} size="18" />
      </button>
    {/if}
  </div>
</header>

<style>
  header {
    container: topbar / inline-size;
  }
  .levels {
    min-width: 234px;
  }
  @container topbar (width < 53rem) {
    .levels {
      min-width: 138px;
    }
    .actions {
      gap: 1px;
    }
  }
  @container topbar (width < 28rem) {
    .levels {
      display: none;
    }
  }
</style>
