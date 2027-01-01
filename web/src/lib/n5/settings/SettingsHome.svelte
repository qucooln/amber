<script lang="ts">
  import UserAvatar from '#lib/components/shared-components/UserAvatar.svelte';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import AmberGuideModal from '#lib/modals/AmberGuideModal.svelte';
  import ServerAboutModal from '#lib/modals/ServerAboutModal.svelte';
  import { AMBER_RELEASES_URL, AMBER_REPOSITORY_URL, AMBER_VERSION } from '#lib/n5/brand/amber.ts';
  import { getAboutInfoQuery, getVersionHistoryQuery } from '#lib/queries/server-info.query.ts';
  import { Route } from '#lib/route.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { updateMyPreferences } from '@immich/sdk';
  import { Icon, Switch, modalManager } from '@immich/ui';
  import {
    mdiAccountGroupOutline,
    mdiAccountKeyOutline,
    mdiAccountOutline,
    mdiApi,
    mdiBellOutline,
    mdiCalendarMonthOutline,
    mdiChevronRight,
    mdiCircleHalfFull,
    mdiCircleMultipleOutline,
    mdiCodeTags,
    mdiCogOutline,
    mdiCursorDefaultOutline,
    mdiDevices,
    mdiDownload,
    mdiFeatureSearchOutline,
    mdiHelpCircleOutline,
    mdiImageMultipleOutline,
    mdiImageSizeSelectLarge,
    mdiInformationOutline,
    mdiLockOutline,
    mdiLockSmart,
    mdiMagnify,
    mdiMapMarkerOutline,
    mdiMotionPauseOutline,
    mdiPackageVariantClosed,
    mdiPaletteOutline,
    mdiPlayCircleOutline,
    mdiRuler,
    mdiServerNetworkOutline,
    mdiServerOutline,
    mdiSpeedometer,
    mdiStarOutline,
    mdiTagOutline,
    mdiTranslate,
    mdiVideoOutline,
  } from '@mdi/js';
  import { createQuery } from '@tanstack/svelte-query';
  import type { Snippet } from 'svelte';
  import { locale, t } from 'svelte-i18n';
  import { amberOptions, setAmberOption } from '../desk/amber-options.svelte.ts';
  import { n5t, type N5Message } from '../i18n.ts';
  import { showLibraryBadges } from '../library/library-badges.svelte.ts';
  import AppearanceMenu from '../shell/AppearanceMenu.svelte';
  import StorageLine from '../shell/StorageLine.svelte';
  import { ACCENT_PRESETS, sameRgb, toHex } from './accent.ts';
  import { updateUserSettings, userSettings, type Mode } from './user-settings.svelte.ts';

  // n5 (Amber): our own settings: what people change, in groups, each
  // in plain words; everything Immich had stays one tap away under «advanced»
  const about = createQuery(getAboutInfoQuery);
  const history = createQuery(getVersionHistoryQuery);

  const MODES: [Mode, N5Message][] = [
    ['light', 'n5_settings_mode_light'],
    ['dark', 'n5_settings_mode_dark'],
    ['system', 'n5_settings_mode_system'],
  ];
  const preset = $derived(ACCENT_PRESETS.find(({ rgb }) => sameRgb(rgb, userSettings.value.accent)));
  const accentName = $derived(
    preset ? $n5t(`n5_accent_${preset.key.replaceAll('-', '_')}` as N5Message) : toHex(userSettings.value.accent),
  );
  const language = $derived.by(() => {
    try {
      return new Intl.DisplayNames([$locale ?? 'en'], { type: 'language' }).of($locale ?? 'en') ?? $locale ?? undefined;
    } catch {
      return $locale ?? undefined;
    }
  });

  let memories = $state(!authManager.authenticated || (authManager.preferences.memories?.enabled ?? true));
  const setMemories = async (enabled: boolean) => {
    memories = enabled;
    try {
      const response = await updateMyPreferences({ userPreferencesUpdateDto: { memories: { enabled } } });
      authManager.setPreferences(response);
    } catch (error) {
      memories = !enabled;
      handleError(error, $n5t('n5_settings_not_saved'));
    }
  };

  const row =
    'flex min-h-[52px] w-full items-center gap-3.5 px-4 py-2 text-start text-[15.5px] text-n5-fg md:min-h-12 md:py-1.5 md:text-sm';
  const control = 'md:flex md:origin-right md:scale-80';

  const desktop = $derived(!mediaQueryManager.maxMd);
  const reduced = $derived(amberOptions.reduced || mediaQueryManager.reducedMotion);
  type Toggle = 'ruler' | 'hover' | 'reduced' | 'motion' | 'labels' | 'calendar';
  const toggle = (key: Toggle, enabled: boolean) => {
    if (key === 'calendar' && enabled) setAmberOption('motion', false);
    setAmberOption(key, enabled);
  };
  const speed: [number, N5Message][] = [
    [0.5, 'n5_ring_slow'],
    [1, 'n5_ring_medium'],
    [2, 'n5_ring_fast'],
  ];
  const size: [number, N5Message][] = [
    [0.8, 'n5_ring_thin'],
    [1, 'n5_ring_regular'],
    [1.25, 'n5_ring_thick'],
  ];

  // These are the existing Immich accordions. Actions still happen on the account settings page.
  const accountLinks = $derived([
    { key: 'password', icon: mdiLockOutline, title: $t('password') },
    { key: 'user-pin-code-settings', icon: mdiLockSmart, title: $t('user_pin_code_settings') },
    { key: 'authorized-devices', icon: mdiDevices, title: $t('authorized_devices') },
    { key: 'user-usage-info', icon: mdiServerOutline, title: $t('user_usage_stats') },
    { key: 'sharing', icon: mdiAccountGroupOutline, title: $t('sharing') },
    { key: 'api-keys', icon: mdiApi, title: $t('api_keys') },
  ]);
  const canManageAccounts = $derived(authManager.authenticated && authManager.user.isAdmin);
  const menu: { id: N5Message; icon: string; labels: N5Message[] }[] = $derived([
    {
      id: 'n5_settings_appearance',
      icon: mdiPaletteOutline,
      labels: [
        'n5_settings_mode',
        'n5_desk_appearance',
        'n5_settings_mode_light',
        'n5_settings_mode_system',
        'n5_appearance_warm',
        'n5_settings_mode_dark',
        'n5_appearance_paper',
        'n5_nav_theme_color',
        'n5_desk_reduce',
        'n5_library_badges_setting',
        'n5_settings_language',
      ],
    },
    {
      id: 'n5_settings_photos',
      icon: mdiImageMultipleOutline,
      labels: [
        'n5_settings_lens_photos',
        'n5_settings_show_memories',
        'n5_nav_color_restore',
        'n5_settings_color_hint',
        'n5_desk_ruler',
        'n5_desk_hover',
      ],
    },
    {
      id: 'n5_ring_settings',
      icon: mdiCircleMultipleOutline,
      labels: ['n5_ring_motion', 'n5_ring_legend', 'n5_ring_align', 'n5_ring_speed', 'n5_ring_size'],
    },
    {
      id: 'n5_settings_account',
      icon: mdiAccountOutline,
      labels: canManageAccounts ? ['n5_va_title', 'n5_va_manage', 'n5_va_create', 'n5_gallery_access_hint'] : [],
    },
    {
      id: 'n5_settings_downloads_notifications',
      icon: mdiDownload,
      labels: ['n5_settings_downloads', 'n5_settings_notifications'],
    },
    {
      id: 'n5_settings_advanced',
      icon: mdiCogOutline,
      labels: canManageAccounts ? ['n5_nav_immich_settings', 'n5_nav_admin'] : ['n5_nav_immich_settings'],
    },
    {
      id: 'n5_settings_about',
      icon: mdiInformationOutline,
      labels: ['n5_desk_guide', 'n5_guide', 'n5_settings_server_status', 'n5_settings_version', 'n5_settings_source'],
    },
  ]);
  let current = $state<N5Message>('n5_settings_appearance');
  let search = $state('');
  const query = $derived(desktop ? search.trim().toLocaleLowerCase() : '');
  const visible = $derived(
    menu.filter(({ id, labels }) => {
      if (!query) return true;
      const extra =
        id === 'n5_settings_account'
          ? accountLinks.map((link) => link.title)
          : id === 'n5_settings_advanced'
            ? [$t('features'), $t('app_settings')]
            : [];
      return [...[id, ...labels].map((key) => $n5t(key)), ...extra].some((text) =>
        text.toLocaleLowerCase().includes(query),
      );
    }),
  );
  const show = (key: N5Message) => visible.some((group) => group.id === key);
  const reveal = (id: N5Message) => {
    current = id;
    const card = document.querySelector(`#${id}`)?.nextElementSibling;
    card?.animate([{ borderColor: 'var(--n5-accent)', boxShadow: '0 0 0 1px var(--n5-accent)' }, {}], {
      duration: 1400,
      easing: 'ease-in',
    });
  };
</script>

{#snippet group(title: N5Message, children: Snippet)}
  {#if show(title)}
    <section class="break-inside-avoid md:pb-6">
      <h2
        id={title}
        class="scroll-mt-2 px-4 pt-5 pb-2 text-xs tracking-[0.2em] text-n5-muted md:flex md:items-center md:justify-between md:ps-0 md:pt-0 md:text-base md:font-semibold md:tracking-normal md:text-n5-fg"
      >
        {$n5t(title)}{#if title === 'n5_ring_settings'}<span class="text-xs font-normal text-n5-muted">
            {$n5t('n5_desk_local')}
          </span>{/if}
      </h2>
      <div
        class="overflow-hidden rounded-xl bg-n5-surface md:border md:border-n5-line md:bg-n5-bg [&>*+*]:border-t [&>*+*]:border-n5-line"
      >
        {@render children()}
      </div>
    </section>
  {/if}
{/snippet}

{#snippet desktopIcon(icon: string)}
  {#if desktop}<Icon {icon} size="20" class="shrink-0 text-n5-muted" aria-hidden />{/if}
{/snippet}

{#snippet profile()}
  {#if authManager.authenticated}
    <a
      href="/user-settings?isOpen=account"
      class="mt-1 flex items-center gap-3.5 rounded-xl bg-n5-surface px-4 py-3.5 hover:bg-n5-surface-2 md:mt-0 md:rounded-none md:bg-transparent md:py-3"
      data-n5-settings-profile
    >
      <UserAvatar user={authManager.user} size="lg" noTitle />
      <span class="min-w-0 flex-1">
        <span class="block truncate text-[17px] font-semibold text-n5-fg">{authManager.user.name}</span>
        <span class="block truncate font-mono text-[11.5px] text-n5-muted">{authManager.user.email}</span>
        <StorageLine />
      </span>
      <Icon icon={mdiChevronRight} size="18" class="text-n5-faint" aria-hidden />
    </a>
  {/if}
{/snippet}

{#snippet link(href: string, icon: string, label: string, value?: string, hint?: string)}
  <a {href} class="{row} hover:bg-n5-surface-2" data-n5-settings-row={href}>
    <Icon {icon} size="20" class="shrink-0 text-n5-muted" aria-hidden />
    <span class="min-w-0 flex-1">
      <span class="block truncate">{label}</span>
      {#if hint}<span class="block truncate text-[12.5px] text-n5-muted">{hint}</span>{/if}
    </span>
    {#if value}<span class="shrink-0 text-[14px] text-n5-muted">{value}</span>{/if}
    <Icon icon={mdiChevronRight} size="18" class="shrink-0 text-n5-faint" aria-hidden />
  </a>
{/snippet}

{#snippet preference(key: Toggle, title: N5Message, icon: string, disabled = false)}
  <label class={row} data-n5-option={key} class:opacity-50={disabled}>
    <Icon {icon} size="20" class="shrink-0 text-n5-muted" aria-hidden />
    <span class="flex-1">{$n5t(title)}</span>
    <Switch
      class={control}
      aria-label={$n5t(title)}
      {disabled}
      checked={amberOptions[key]}
      onCheckedChange={(value: boolean) => toggle(key, value)}
    />
  </label>
{/snippet}

{#snippet options(key: 'speed' | 'size', title: N5Message, icon: string, items: [number, N5Message][])}
  <div class="{row} flex-wrap" data-n5-option={key}>
    <Icon {icon} size="20" class="shrink-0 text-n5-muted" aria-hidden />
    <span class="flex-1">{$n5t(title)}</span>
    <div class="grid grid-cols-3 gap-1 rounded-lg bg-n5-surface p-1" role="radiogroup" aria-label={$n5t(title)}>
      {#each items as [value, name] (value)}
        <button
          type="button"
          role="radio"
          aria-checked={amberOptions[key] === value}
          data-n5-value={value}
          class="rounded-md px-3 py-1 text-[13px] text-n5-muted hover:text-n5-fg aria-checked:bg-n5-bg aria-checked:text-n5-fg aria-checked:shadow-sm"
          onclick={() => setAmberOption(key, value)}
        >
          {$n5t(name)}
        </button>
      {/each}
    </div>
  </div>
{/snippet}

{#snippet rings()}
  {@render preference('motion', 'n5_ring_motion', mdiPlayCircleOutline, reduced)}
  {@render options('speed', 'n5_ring_speed', mdiSpeedometer, speed)}
  {@render options('size', 'n5_ring_size', mdiImageSizeSelectLarge, size)}
  {@render preference('calendar', 'n5_ring_align', mdiCalendarMonthOutline)}
  {@render preference('labels', 'n5_ring_legend', mdiMapMarkerOutline)}
{/snippet}

{#snippet account()}
  {@render profile()}
  {#if canManageAccounts}
    {@render link(
      Route.viewerAdmin(),
      mdiAccountKeyOutline,
      $n5t('n5_va_title'),
      undefined,
      $n5t('n5_gallery_access_hint'),
    )}
  {/if}
  {#if desktop}
    {#each accountLinks as entry (entry.key)}
      {@render link('/user-settings?isOpen=' + entry.key, entry.icon, entry.title)}
    {/each}
  {/if}
{/snippet}

{#snippet appearance()}
  <div class="px-4 pt-3.5 pb-3 md:flex md:min-h-12 md:flex-wrap md:items-center md:gap-3.5 md:py-1.5">
    {@render desktopIcon(mdiCircleHalfFull)}
    <span class="text-[15.5px] text-n5-fg md:flex-1 md:text-sm">{$n5t('n5_settings_mode')}</span>
    <div
      role="radiogroup"
      class="mt-2.5 grid grid-cols-3 gap-0.5 rounded-[10px] bg-n5-bg/60 p-0.5 md:mt-0 md:bg-n5-surface"
      data-n5-mode
    >
      {#each MODES as [mode, label] (mode)}
        <button
          type="button"
          role="radio"
          aria-checked={userSettings.value.mode === mode}
          class={[
            'h-10 rounded-lg text-[14.5px] md:h-8 md:px-2.5 md:text-[13px]',
            userSettings.value.mode === mode
              ? 'bg-n5-surface-2 text-n5-fg md:bg-n5-bg md:shadow-sm'
              : 'text-n5-muted hover:text-n5-fg',
          ]}
          onclick={() => updateUserSettings({ mode })}
        >
          {$n5t(label)}
        </button>
      {/each}
    </div>
  </div>
  {#if desktop}<AppearanceMenu previews />{/if}
  <a href="/settings/theme" class="{row} hover:bg-n5-surface-2" data-n5-settings-row="/settings/theme">
    <Icon icon={mdiPaletteOutline} size="20" class="shrink-0 text-n5-muted" aria-hidden />
    <span class="flex-1">{$n5t('n5_nav_theme_color')}</span>
    <span class="text-[14px] text-n5-muted">{accentName}</span>
    <span class="size-5 rounded-full bg-n5-accent" aria-hidden="true"></span>
    <Icon icon={mdiChevronRight} size="18" class="shrink-0 text-n5-faint" aria-hidden />
  </a>
  {#if desktop}{@render preference('reduced', 'n5_desk_reduce', mdiMotionPauseOutline)}{/if}
  <label class={row}>
    <Icon icon={mdiTagOutline} size="20" class="shrink-0 text-n5-muted" aria-hidden />
    <span class="flex-1">{$n5t('n5_library_badges_setting')}</span>
    <Switch class={control} bind:checked={$showLibraryBadges} />
  </label>
  {@render link('/user-settings?isOpen=app-settings', mdiTranslate, $n5t('n5_settings_language'), language)}
{/snippet}

{#snippet photos()}
  <label class={row}>
    <Icon icon={mdiImageMultipleOutline} size="20" class="shrink-0 text-n5-muted" aria-hidden />
    <span class="flex-1">{$n5t('n5_settings_lens_photos')}</span>
    <Switch
      class={control}
      checked={userSettings.value.lensPhotos}
      onCheckedChange={(checked: boolean) => updateUserSettings({ lensPhotos: checked })}
    />
  </label>
  <label class={row}>
    <Icon icon={mdiStarOutline} size="20" class="shrink-0 text-n5-muted" aria-hidden />
    <span class="flex-1">{$n5t('n5_settings_show_memories')}</span>
    <Switch class={control} checked={memories} onCheckedChange={(checked: boolean) => setMemories(checked)} />
  </label>
  {#if desktop}
    {@render preference('ruler', 'n5_desk_ruler', mdiRuler)}
    {@render preference('hover', 'n5_desk_hover', mdiCursorDefaultOutline)}
  {/if}
  {@render link(
    '/settings/color',
    mdiVideoOutline,
    $n5t('n5_nav_color_restore'),
    undefined,
    $n5t('n5_settings_color_hint'),
  )}
{/snippet}

{#snippet downloads()}
  {@render link('/user-settings?isOpen=download-settings', mdiDownload, $n5t('n5_settings_downloads'))}
  {@render link('/user-settings?isOpen=notifications', mdiBellOutline, $n5t('n5_settings_notifications'))}
{/snippet}

{#snippet aboutRows()}
  {#if desktop}
    <button
      type="button"
      class="{row} hover:bg-n5-surface-2"
      data-n5-settings-guide
      onclick={() => modalManager.show(AmberGuideModal, {})}
    >
      <Icon icon={mdiHelpCircleOutline} size="20" class="shrink-0 text-n5-muted" aria-hidden />
      <span class="flex-1">{$n5t('n5_guide')}</span>
      <span class="text-xs text-n5-muted">{$n5t('n5_desk_guide')}</span>
      <Icon icon={mdiChevronRight} size="18" class="text-n5-faint" aria-hidden />
    </button>
  {/if}
  <a href={AMBER_RELEASES_URL} target="_blank" rel="noreferrer" class="{row} hover:bg-n5-surface-2">
    {@render desktopIcon(mdiPackageVariantClosed)}
    <span class="flex-1">{$n5t('amberReleases')}</span>
    <span class="font-mono text-[13px] text-n5-muted" data-n5-version>Amber v{AMBER_VERSION}</span>
    <Icon icon={mdiChevronRight} size="18" class="shrink-0 text-n5-faint" aria-hidden />
  </a>
  <button
    type="button"
    class="{row} hover:bg-n5-surface-2"
    onclick={() =>
      about.data && modalManager.show(ServerAboutModal, { versions: history.data ?? [], info: about.data })}
  >
    {@render desktopIcon(mdiServerNetworkOutline)}
    <span class="flex-1">{$n5t('n5_settings_server_status')}</span>
    {#if about.data}
      <span class="font-mono text-[13px] text-n5-muted" data-n5-server-version>Immich {about.data.version}</span>
    {/if}
    <Icon icon={mdiChevronRight} size="18" class="shrink-0 text-n5-faint" aria-hidden />
  </button>
  <a href={AMBER_REPOSITORY_URL} target="_blank" rel="noreferrer" class="{row} hover:bg-n5-surface-2">
    {@render desktopIcon(mdiCodeTags)}
    <span class="min-w-0 flex-1">
      <span class="block">{$n5t('n5_settings_source')}</span>
      <span class="block text-[12.5px] text-n5-muted" data-n5-based-on>{$n5t('n5_settings_based_on')}</span>
    </span>
    <Icon icon={mdiChevronRight} size="18" class="shrink-0 text-n5-faint" aria-hidden />
  </a>
{/snippet}

{#snippet advanced()}
  {#if desktop}
    {@render link('/user-settings?isOpen=app-settings', mdiCogOutline, $t('app_settings'))}
    {@render link('/user-settings?isOpen=feature', mdiFeatureSearchOutline, $t('features'))}
  {/if}
  {@render link(
    Route.userSettings(),
    mdiCogOutline,
    $n5t('n5_nav_immich_settings'),
    undefined,
    $n5t('n5_settings_immich_hint'),
  )}
  {#if canManageAccounts}
    {@render link('/admin', mdiLockOutline, $n5t('n5_nav_admin'))}
  {/if}
{/snippet}

<!-- n5: on a computer a menu of the groups in its own soft
     panel on the left, the groups beside it -->
<div
  class="pb-8 md:grid md:grid-cols-[minmax(140px,185px)_minmax(0,1fr)] md:items-start md:gap-4 lg:gap-6"
  data-n5-settings
>
  <nav class="sticky top-0 hidden flex-col gap-1 rounded-xl bg-n5-surface p-2 md:flex" data-n5-settings-menu>
    <label
      class="mb-2 flex h-9 items-center gap-1.5 rounded-lg border border-n5-line bg-n5-bg px-2.5 focus-within:border-n5-accent-line"
    >
      <Icon icon={mdiMagnify} size="16" class="shrink-0 text-n5-muted" aria-hidden />
      <input
        type="search"
        class="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
        bind:value={search}
        aria-label={$n5t('n5_settings_search')}
        placeholder={$n5t('n5_settings_search')}
      />
    </label>
    {#each visible as { id, icon } (id)}
      <a
        href="#{id}"
        aria-current={current === id ? 'location' : undefined}
        class="flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1 text-[13px] hover:bg-n5-fg/5 aria-[current=location]:bg-n5-accent-bg aria-[current=location]:font-semibold aria-[current=location]:text-(--n5-nav-active)"
        onclick={() => reveal(id)}
      >
        <Icon {icon} size="16" class="shrink-0" aria-hidden />{$n5t(id)}
      </a>
    {/each}
    <button
      class="flex min-h-9 items-center gap-2.5 border-t border-n5-line px-2.5 pt-1 text-[13px] text-n5-muted hover:text-n5-fg"
      type="button"
      onclick={() => modalManager.show(AmberGuideModal, {})}
    >
      <Icon icon={mdiHelpCircleOutline} size="16" aria-hidden />{$n5t('n5_guide')}
    </button>
  </nav>
  <div class="@container/groups">
    <div
      class="mx-auto flex w-full max-w-2xl flex-col gap-x-6 md:mx-0 md:block @min-[944px]/groups:max-w-[2328px] @min-[944px]/groups:columns-2 @min-[1600px]/groups:columns-3"
    >
      {#if !desktop}
        {#if canManageAccounts}{@render group('n5_settings_account', account)}{:else}{@render profile()}{/if}
      {/if}

      {@render group('n5_settings_appearance', appearance)}
      {@render group('n5_settings_photos', photos)}
      {#if desktop}
        {@render group('n5_ring_settings', rings)}
        {@render group('n5_settings_account', account)}
      {/if}
      {@render group('n5_settings_downloads_notifications', downloads)}
      {#if desktop}
        {@render group('n5_settings_advanced', advanced)}
        {@render group('n5_settings_about', aboutRows)}
      {:else}
        {@render group('n5_settings_about', aboutRows)}
        {@render group('n5_settings_advanced', advanced)}
      {/if}
      {#if visible.length === 0}<p class="py-10 text-center text-sm text-n5-muted">{$t('no_results')}</p>{/if}

      {#if !query}
        <a
          href={Route.logout()}
          class="mt-6 flex h-12 break-inside-avoid items-center justify-center rounded-xl bg-n5-surface text-[15.5px] text-red-400 hover:bg-n5-surface-2 md:mt-0 md:text-sm"
          data-n5-sign-out
        >
          {$n5t('n5_settings_sign_out')}
        </a>
      {/if}
    </div>
  </div>
</div>

<style>
  @media (min-width: 48rem) and (max-width: 68rem) {
    [data-n5-settings] {
      grid-template-columns: minmax(0, 1fr);
    }
    [data-n5-settings-menu] {
      position: static;
      flex-flow: row wrap;
      align-items: center;
    }
    [data-n5-settings-menu] label {
      width: 100%;
      margin: 0;
    }
    [data-n5-settings-menu] button {
      border: 0;
      padding-top: 0;
    }
  }
</style>
