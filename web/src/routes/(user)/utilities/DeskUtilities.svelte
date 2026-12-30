<script lang="ts">
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import AppDownloadModal from '#lib/modals/AppDownloadModal.svelte';
  import ObtainiumConfigModal from '#lib/modals/ObtainiumConfigModal.svelte';
  import { whenText } from '#lib/n5/desk/when-text.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import { Route } from '#lib/route.ts';
  import { getByteUnitString } from '#lib/utils/byte-units.ts';
  import { Icon, modalManager } from '@immich/ui';
  import {
    mdiCellphoneArrowDownVariant,
    mdiContentDuplicate,
    mdiCrosshairsGps,
    mdiImageSizeSelectLarge,
    mdiLinkEdit,
    mdiShieldCheckOutline,
    mdiStateMachine,
  } from '@mdi/js';
  import { onMount } from 'svelte';
  import { locale, t } from 'svelte-i18n';

  // n5: the utilities of a computer as cards of at
  // least 260px, each with what it finds in the library now (GET /api/n5/library/utilities; the backup from
  // /api/n5/me/status, as the status bar) and what to do about it. Under them, upstream's downloads
  type Counts = { duplicates: number; largest: number; noPlace: number };
  type Backup = { last: string | null; copies: number; offsite: number; stale: boolean } | null;

  let counts = $state<Counts>();
  let backup = $state<Backup>();

  onMount(() => {
    const controller = new AbortController();
    const json = (url: string) =>
      fetch(url, { signal: controller.signal }).then((response) => (response.ok ? response.json() : undefined));
    json('/api/n5/library/utilities')
      .then((value?: Counts) => (counts = value))
      .catch(() => {});
    json('/api/n5/me/status')
      .then((value?: { backup: Backup }) => (backup = value?.backup))
      .catch(() => {});
    return () => controller.abort();
  });

  const number = (value: number) => value.toLocaleString($locale ?? undefined);
  const when = (iso: string) => whenText(iso, (key, values) => $n5t(key, values), $locale ?? undefined);

  type Card = {
    href?: string;
    onclick?: () => void;
    icon: string;
    title: string;
    n?: string;
    sub?: string;
    act?: string;
  };
  const cards = $derived<Card[]>([
    {
      href: Route.duplicatesUtility(),
      icon: mdiContentDuplicate,
      title: $n5t('n5_util_duplicates'),
      n: counts ? $n5t('n5_util_groups', { count: number(counts.duplicates) }) : undefined,
      act: $n5t('n5_util_go'),
    },
    {
      href: Route.largeFileUtility(),
      icon: mdiImageSizeSelectLarge,
      title: $n5t('n5_util_large'),
      n: counts ? getByteUnitString(counts.largest, $locale ?? undefined) : undefined,
      sub: $n5t('n5_util_largest'),
      act: $n5t('n5_util_look'),
    },
    {
      href: Route.geolocationUtility(),
      icon: mdiCrosshairsGps,
      title: $n5t('n5_util_place'),
      n: counts ? $n5t('n5_util_photos', { count: number(counts.noPlace) }) : undefined,
      sub: $n5t('n5_util_no_place'),
      act: $n5t('n5_util_fill'),
    },
    { href: Route.workflows(), icon: mdiStateMachine, title: $t('workflows'), act: $n5t('n5_util_manage') },
    ...(backup === undefined
      ? []
      : [
          {
            href: authManager.user.isAdmin ? Route.backups() : undefined,
            icon: mdiShieldCheckOutline,
            title: $n5t('n5_util_backup'),
            n: backup ? $n5t('n5_status_copies', { count: backup.copies }) : undefined,
            sub: backup?.last
              ? [
                  $n5t('n5_status_backup', { time: when(backup.last) }),
                  backup.offsite > 0
                    ? $n5t('n5_status_offsite', { count: backup.offsite })
                    : $n5t('n5_status_no_offsite'),
                  backup.stale ? $n5t('n5_status_stale') : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
              : $n5t('n5_status_backup_none'),
            act: authManager.user.isAdmin ? $n5t('n5_util_details') : undefined,
          },
        ]),
  ]);
  const downloads = $derived<Card[]>([
    {
      onclick: () => modalManager.show(ObtainiumConfigModal, {}),
      icon: mdiLinkEdit,
      title: $t('obtainium_configurator'),
    },
    {
      onclick: () => modalManager.show(AppDownloadModal, {}),
      icon: mdiCellphoneArrowDownVariant,
      title: $t('app_download_links'),
    },
  ]);
</script>

{#snippet card(item: Card)}
  <svelte:element
    this={item.href ? 'a' : 'button'}
    role={item.href ? 'link' : 'button'}
    href={item.href}
    type={item.href ? undefined : 'button'}
    onclick={item.onclick}
    class="grid grid-cols-[34px_1fr_auto] gap-x-3 gap-y-0.5 rounded-[14px] bg-n5-fg/4.5 p-4 text-start hover:bg-n5-fg/7.5"
    data-n5-util
  >
    <Icon icon={item.icon} size="26" class="row-span-3 text-n5-accent" aria-hidden />
    <b class="text-sm">{item.title}</b>
    <span class="text-[12.5px] text-n5-fg/70 tabular-nums">{item.n ?? ''}</span>
    {#if item.sub}
      <small class="col-span-2 col-start-2 text-xs text-n5-muted">{item.sub}</small>
    {/if}
    {#if item.act}
      <span
        class="col-start-2 mt-2.5 inline-flex h-7 items-center justify-self-start rounded-lg bg-n5-fg/[0.07] px-3 text-[12.5px] font-semibold"
      >
        {item.act}
      </span>
    {/if}
  </svelte:element>
{/snippet}

<div class="px-5 pb-6" data-n5-desk-utilities>
  <div class="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
    {#each cards as item (item.title)}
      {@render card(item)}
    {/each}
  </div>
  <h2 class="mt-6 mb-3 text-[14.5px] font-bold">{$t('download')}</h2>
  <div class="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
    {#each downloads as item (item.title)}
      {@render card(item)}
    {/each}
  </div>
</div>
