<script lang="ts">
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import AssetChangeDateModal from '#lib/modals/AssetChangeDateModal.svelte';
  import GeolocationPointPickerModal from '#lib/modals/GeolocationPointPickerModal.svelte';
  import { Route } from '#lib/route.ts';
  import { locale } from '#lib/stores/preferences.store.ts';
  import { getDimensions } from '#lib/utils/asset-utils.ts';
  import { getByteUnitString } from '#lib/utils/byte-units.ts';
  import { getCameraName } from '#lib/utils/camera-utils.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { isPhotosRoute, isSharedLinkRoute, navigate } from '#lib/utils/navigation.ts';
  import { fromISODateTime, fromISODateTimeUTC, toTimelineAsset } from '#lib/utils/timeline-util.ts';
  import { AssetVisibility, updateAsset, type AssetResponseDto } from '@immich/sdk';
  import { Icon, modalManager } from '@immich/ui';
  import { mdiChevronRight } from '@mdi/js';
  import { DateTime } from 'luxon';
  import { tick } from 'svelte';
  import { t } from 'svelte-i18n';
  import { slide } from 'svelte/transition';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { n5t } from '../../i18n.ts';
  import { tauOf } from '../../lens/year-layout.ts';
  import { userSettings } from '../../settings/user-settings.svelte.ts';
  import { EASE, reducedMotion } from '../../theme/motion.ts';
  import RingMini from './RingMini.svelte';
  import { KIND_LABEL, copiesLine, lensName, loadAssetInfo, photoKinds, type AssetInfo } from './asset-info.ts';

  // n5: the date as the sheet's title and the time beside it; the camera
  // and, beside it, the little rings (the photo's year, and where in it); then a table: the place, the file and its
  // copies (server/src/n5/info). Upstream's description, rating, people, map, albums and tags follow (DetailPanel).
  // On a phone a sheet: its top dragged down closes it; on a computer (sheet false) the side panel's own close does.
  type Props = { asset: AssetResponseDto; isOwner: boolean; sheet?: boolean };
  let { asset = $bindable(), isOwner, sheet = true }: Props = $props();

  const id = $derived(asset.id);
  let info = $state<{ id: string; value?: AssetInfo; failed?: boolean }>();
  $effect(() => {
    const current = id;
    const controller = new AbortController();
    info = { id: current };
    loadAssetInfo(current, controller.signal)
      .then((value) => {
        if (info?.id === current) {
          info = { id: current, value };
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && info?.id === current) {
          info = { id: current, failed: true };
        }
      });
    return () => controller.abort();
  });

  const kinds = $derived(photoKinds(asset, info?.id === id ? info.value?.kinds : undefined));
  const exif = $derived(asset.exifInfo);
  const timeZone = $derived(exif?.timeZone ?? undefined);
  const dateTime = $derived(
    timeZone && exif?.dateTimeOriginal
      ? fromISODateTime(exif.dateTimeOriginal, timeZone)
      : fromISODateTimeUTC(asset.localDateTime),
  );
  // «2022年9月11日 星期日», «Sunday, September 11, 2022»
  const title = $derived.by(() => {
    const options = { locale: $locale };
    if (/^(zh|ja|ko)/.test($locale ?? '')) {
      return `${dateTime.toLocaleString(DateTime.DATE_FULL, options)} ${dateTime.toLocaleString({ weekday: 'long' }, options)}`;
    }
    return dateTime.toLocaleString(DateTime.DATE_HUGE, options);
  });
  const time = $derived(dateTime.toLocaleString(DateTime.TIME_SIMPLE, { locale: $locale }));

  const camera = $derived(exif?.make || exif?.model ? getCameraName(exif.make, exif.model) : undefined);
  const lens = $derived(lensName(exif, $n5t, $locale));
  const exposure = $derived(
    [
      exif?.fNumber ? `ƒ/${exif.fNumber.toLocaleString($locale)}` : '',
      exif?.exposureTime ? `${exif.exposureTime} s` : '',
      exif?.iso ? `ISO ${exif.iso}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  );

  const year = $derived(Number(asset.localDateTime.slice(0, 4)));
  const tau = $derived(tauOf(asset.localDateTime));

  const canLocate = $derived(
    sheet &&
      userSettings.value.lensPhotos &&
      !isSharedLinkRoute(page.route.id) &&
      (isOwner || isPhotosRoute(page.route.id)) &&
      asset.visibility === AssetVisibility.Timeline &&
      !asset.isTrashed &&
      year >= 1900,
  );
  const locate = async () => {
    const current = asset;
    assetViewerManager.closeDetailPanel();
    // In a search stay within the same subset. From an album the ring is in the library.
    if (isPhotosRoute(page.route.id)) {
      await navigate({ targetRoute: 'current', assetId: null }, { reset: false });
    } else {
      await goto(Route.photos());
    }
    await tick();
    if (page.url.pathname === Route.photos()) {
      dispatchEvent(new CustomEvent('n5-locate-ring', { detail: { asset: current } }));
    }
  };

  const place = $derived([exif?.city ?? exif?.state, exif?.country].filter(Boolean).join(' · '));
  const coordinates = $derived.by(() => {
    const lat = exif?.latitude;
    const lng = exif?.longitude;
    if (!lat || !lng) {
      return '';
    }
    return `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lng).toFixed(2)}°${lng >= 0 ? 'E' : 'W'}`;
  });
  const file = $derived.by(() => {
    const parts = [asset.originalFileName];
    if (exif?.fileSizeInByte) {
      parts.push(getByteUnitString(exif.fileSizeInByte, $locale));
    }
    if (exif?.exifImageWidth && exif.exifImageHeight) {
      const { width, height } = getDimensions(exif);
      parts.push(`${width} × ${height}`);
    }
    return parts.join(' · ');
  });

  const copies = $derived(info?.value ? copiesLine(info.value.copies, $n5t, $locale) : undefined);
  const DOT = { good: 'bg-[#34c759]', wait: 'bg-(--n5-accent)', bad: 'bg-[#ff453a]', unknown: 'bg-(--n5-faint)' };

  const changeDate = async () => {
    if (isOwner) {
      await modalManager.show(AssetChangeDateModal, {
        asset: toTimelineAsset(asset),
        initialDate: dateTime,
        initialTimeZone: timeZone,
      });
    }
  };
  const changePlace = async () => {
    const point = await modalManager.show(GeolocationPointPickerModal, { asset });
    if (!point) {
      return;
    }
    try {
      asset = await updateAsset({ id: asset.id, updateAssetDto: { latitude: point.lat, longitude: point.lng } });
    } catch (error) {
      handleError(error, $t('errors.unable_to_change_location'));
    }
  };

  // the sheet's top dragged down closes it, as iOS's sheets (a finger's pointer stays with what it went down on)
  let start: { y: number; at: number } | undefined;
  let dragged = 0;
  // a drag is not a tap on the date under it
  let swallowClick = false;
  const sheetOf = (event: Event) => (event.currentTarget as HTMLElement).closest<HTMLElement>('[data-n5-detail-panel]');
  const onPointerDown = (event: PointerEvent) => {
    start = sheet && event.isPrimary ? { y: event.clientY, at: performance.now() } : undefined;
    dragged = 0;
  };
  const onPointerMove = (event: PointerEvent) => {
    const sheet = sheetOf(event);
    if (!start || !sheet || !event.isPrimary) {
      return;
    }
    dragged = Math.max(0, event.clientY - start.y);
    sheet.style.transition = 'none';
    sheet.style.transform = dragged ? `translateY(${dragged}px)` : '';
  };
  const onPointerUp = (event: PointerEvent) => {
    const sheet = sheetOf(event);
    if (!start || !sheet || !event.isPrimary) {
      return;
    }
    const fast = dragged / Math.max(1, performance.now() - start.at) > 0.5;
    start = undefined;
    swallowClick = dragged > 8;
    if (dragged > 80 || (fast && dragged > 24)) {
      // (upstream's way out takes it on down from where it is)
      assetViewerManager.closeDetailPanel();
      return;
    }
    sheet.style.transition = reducedMotion() ? 'none' : `transform 260ms ${EASE.ios}`;
    sheet.style.transform = '';
  };
  const onClickCapture = (event: MouseEvent) => {
    if (swallowClick) {
      swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
    }
  };
</script>

<div class="px-4 pb-1 text-(--n5-fg)" data-n5-phone-info>
  <div
    class={sheet ? 'touch-none select-none' : undefined}
    role="presentation"
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerUp}
    onclickcapture={onClickCapture}
    data-n5-info-head
  >
    {#if sheet}
      <button
        type="button"
        class="mx-auto flex h-6 w-20 items-center justify-center"
        aria-label={$t('close')}
        onclick={() => assetViewerManager.closeDetailPanel()}
      >
        <span class="block h-1.25 w-9 rounded-full bg-(--n5-faint)"></span>
      </button>
    {/if}
    <div class="flex items-baseline justify-between gap-3 pt-1 pb-3.5">
      <button
        type="button"
        class="min-w-0 text-start text-[22px] leading-tight font-bold"
        title={isOwner ? $t('edit_date') : undefined}
        disabled={!isOwner}
        onclick={changeDate}
        data-n5-info-date
        data-testid="detail-panel-edit-date-button"
      >
        {title}
      </button>
      <span class="shrink-0 text-[15px] text-(--n5-muted)" data-n5-info-time>{time}</span>
    </div>
    <!-- n5: what kind of picture it is (a screenshot, a portrait, …: server/src/n5/info/kinds.ts) -->
    {#if kinds.length > 0}
      <div class="-mt-2 mb-3 flex flex-wrap gap-1.5" data-n5-info-kinds>
        {#each kinds as kind, index (kind)}
          <span
            class={[
              'rounded-md px-2 py-0.5 text-[13px]',
              index === 0 ? 'bg-(--n5-accent)/20 text-(--n5-fg)' : 'bg-(--n5-surface) text-(--n5-muted)',
            ]}
          >
            {$n5t(KIND_LABEL[kind])}
          </span>
        {/each}
      </div>
    {/if}
  </div>

  <div class="flex gap-3">
    <div class="min-w-0 flex-1 rounded-2xl bg-(--n5-surface) px-4 pt-3.5 pb-4" data-n5-info-camera>
      {#if camera}
        <a
          href={Route.search({ make: exif?.make ?? undefined, model: exif?.model ?? undefined })}
          class="block truncate text-[17px] font-bold"
          title="{$t('search_for')} {camera}"
        >
          {camera}
        </a>
      {:else}
        <p class="text-[17px] font-bold">{$n5t('n5_info_no_camera')}</p>
      {/if}
      {#if lens}
        <p class="mt-0.5 truncate text-[15px] text-(--n5-muted)">{lens}</p>
      {/if}
      <div class="my-3 h-px bg-current opacity-15"></div>
      <p class="text-[15px] text-(--n5-muted)">{exposure || $n5t('n5_info_no_exposure')}</p>
    </div>
    <button
      type="button"
      disabled={!canLocate}
      aria-label={canLocate ? $n5t('n5_ins_locate') + ' ' + year : undefined}
      onclick={locate}
      class="flex w-28 shrink-0 flex-col items-center justify-center rounded-2xl bg-(--n5-surface) pt-2 pb-2.5 text-(--n5-muted) enabled:active:bg-n5-accent-bg disabled:opacity-100"
      data-n5-info-ring
    >
      {#if info?.value || info?.failed}
        <RingMini years={info.value?.years ?? [year]} {year} {tau} label={$n5t('n5_info_ring', { year })} />
      {:else}
        <div class="size-24"></div>
      {/if}
      <span class="flex items-center text-[14px] tabular-nums">
        {year}{#if canLocate}<Icon icon={mdiChevronRight} size="15" aria-hidden />{/if}
      </span>
    </button>
  </div>

  <dl class="mt-3 rounded-2xl bg-(--n5-surface) text-[15px]" data-n5-info-table>
    {#if place || isOwner}
      <div class="flex gap-4 px-4 py-3.5" data-n5-info-place>
        <dt class="w-12 shrink-0 text-(--n5-muted)">{$n5t('n5_info_place')}</dt>
        <dd class="min-w-0 flex-1">
          {#if place}
            <button
              type="button"
              class="block w-full text-start"
              disabled={!isOwner}
              title={isOwner ? $t('edit_location') : undefined}
              onclick={changePlace}
            >
              <span class="block">{place}</span>
              {#if coordinates}
                <span class="mt-0.5 block text-[13px] text-(--n5-muted) tabular-nums">{coordinates}</span>
              {/if}
            </button>
          {:else}
            <button type="button" class="text-(--n5-accent)" title={$t('edit_location')} onclick={changePlace}>
              {$n5t('n5_info_add_place')}
            </button>
          {/if}
        </dd>
      </div>
    {/if}
    <div class="flex gap-4 border-t border-(--n5-line) px-4 py-3.5 first:border-t-0" data-n5-info-file>
      <dt class="w-12 shrink-0 text-(--n5-muted)">{$n5t('n5_info_file')}</dt>
      <dd class="min-w-0 flex-1">
        <button
          type="button"
          class="block w-full text-start wrap-anywhere"
          disabled={!isOwner}
          title={isOwner ? $t('show_file_location') : undefined}
          onclick={() => assetViewerManager.toggleAssetPath()}
        >
          {file}
        </button>
        {#if isOwner && assetViewerManager.isShowAssetPath}
          <p class="mt-1 text-[13px] break-all text-(--n5-muted)" transition:slide={{ duration: 200 }}>
            {asset.originalPath}
          </p>
        {/if}
      </dd>
    </div>
    {#if !info?.failed}
      <div class="flex gap-4 border-t border-(--n5-line) px-4 py-3.5" data-n5-info-copies>
        <dt class="w-12 shrink-0 text-(--n5-muted)">{$n5t('n5_info_copies')}</dt>
        <dd class="min-w-0 flex-1">
          {#if copies}
            <p class="flex gap-2">
              <span class="mt-[0.45em] size-2 shrink-0 rounded-full {DOT[copies.tone]}" data-tone={copies.tone}></span>
              <span>{copies.main}</span>
            </p>
            {#if copies.notes.length > 0}
              <p class="mt-0.5 ps-4 text-[13px] text-(--n5-muted)">{copies.notes.join(' · ')}</p>
            {/if}
          {:else}
            <p class="text-(--n5-faint)">…</p>
          {/if}
        </dd>
      </div>
    {/if}
  </dl>
</div>
