<script lang="ts">
  import ActionMenuItem from '#lib/components/ActionMenuItem.svelte';
  import LoadingDots from '#lib/components/LoadingDots.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { languageManager } from '#lib/managers/language-manager.svelte.ts';
  import { footageAddToCollection, forFootage } from '#lib/n5/footage/footage-viewer.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import PhotoAction from '#lib/n5/theme/PhotoAction.svelte';
  import { photoTools } from '#lib/n5/theme/photo-icons.ts';
  import LiveBadge from '#lib/n5/viewer/LiveBadge.svelte';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { getPublicConfigQuery } from '#lib/queries/config-public.query.ts';
  import { getAlbumAssetActions } from '#lib/services/album.service.ts';
  import { getGlobalActions } from '#lib/services/app.service.ts';
  import { getAssetActions } from '#lib/services/asset.service.ts';
  import { getPersonAssetActions } from '#lib/services/person.service.ts';
  import { getStackActions } from '#lib/services/stack.service.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { getSharedLink, withoutIcons } from '#lib/utils.ts';
  import {
    AssetTypeEnum,
    type AlbumResponseDto,
    type AssetResponseDto,
    type PersonResponseDto,
    type StackResponseDto,
  } from '@immich/sdk';
  import { CommandPaletteDefaultProvider, Theme, Tooltip, themeManager, type ActionItem } from '@immich/ui';
  import { mdiArrowLeft, mdiArrowRight, mdiDotsVertical, mdiVideoOutline } from '@mdi/js';
  import { setContext } from 'svelte';
  import { locale, t } from 'svelte-i18n';

  const query = createPreloadedQuery(getPublicConfigQuery);
  const publicConfig = $derived(query.data);

  interface Props {
    asset: AssetResponseDto;
    album?: AlbumResponseDto;
    person?: PersonResponseDto | null;
    stack?: StackResponseDto;
    onClose?: () => void;
    isPlayingOriginalVideo: boolean;
    setPlayOriginalVideo: (value: boolean) => void;
  }

  let {
    asset,
    album,
    person = null,
    stack,
    onClose,
    isPlayingOriginalVideo = false,
    setPlayOriginalVideo,
  }: Props = $props();

  setContext(photoTools, true);
  const isOwner = $derived(authManager.authenticated && asset.ownerId === authManager.user.id);

  const { Cast } = $derived(getGlobalActions($t));

  const Close: ActionItem = $derived({
    title: $t('go_back'),
    icon: languageManager.rtl ? mdiArrowRight : mdiArrowLeft,
    $if: () => !!onClose && !assetViewerManager.isFaceEditMode && !assetViewerManager.isEditFacesPanelOpen,
    onAction: () => onClose?.(),
    shortcuts: [{ key: 'Escape' }],
  });

  const PlayOriginalVideo: ActionItem = $derived({
    title: isPlayingOriginalVideo ? $t('play_transcoded_video') : $t('play_original_video'),
    icon: mdiVideoOutline,
    $if: () => asset.type === AssetTypeEnum.Video,
    onAction: () => setPlayOriginalVideo(!isPlayingOriginalVideo),
  });

  // n5: footage hides the photo-only actions and may be rated by footage space members
  const Actions = $derived(
    forFootage(getAssetActions($t, { ...asset, stackPrimaryAssetId: stack?.primaryAssetId }, album), asset),
  );
  const motion = $derived(assetViewerManager.isPlayingMotionPhoto ? Actions.StopMotionPhoto : Actions.PlayMotionPhoto);
  const N5AddToCollection = $derived(footageAddToCollection(asset, $n5t('n5_add_to_collection')));
  const StackActions = $derived(getStackActions($t, stack, asset));
  const sharedLink = getSharedLink();
  // n5: the buttons in the theme's own colors, as the viewer's ground (white in light mode)
  const ink = $derived(themeManager.value === Theme.Dark ? 'dark' : '');
  // n5: a computer's bar, as the design's
  const desk = $derived(!mediaQueryManager.maxMd);
  const viewerWhen = $derived(
    new Date(asset.localDateTime).toLocaleString($locale ?? undefined, {
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    }),
  );
  const viewerWhere = $derived([asset.exifInfo?.city, asset.exifInfo?.country].filter(Boolean).join(' · '));
</script>

<CommandPaletteDefaultProvider name={$t('assets')} actions={withoutIcons([Close, Cast, ...Object.values(Actions)])} />

<!-- n5 (Amber): on a phone the actions become a bar at the bottom (workbench.css, data-n5-viewer-bar); the dark outline
     for light icons only in dark mode (in light mode it greyed the white shade under the bar) -->
<div
  class="relative isolate flex h-16 place-items-center justify-between px-3 transition-transform duration-200"
  data-n5-viewer-bar
>
  <!-- n5: data-n5-viewer-shade, gone on a touch screen with «back» (workbench.css) -->
  <div
    class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-24 bg-(--n5-viewer-bg)/40 mask-smoothstep-to-bottom"
    data-n5-viewer-shade
  ></div>
  <!-- n5: data-n5-viewer-back, what the edge swipe back does (lib/n5/shell/edge-swipe.ts) -->
  <!-- n5: the theme's own buttons (dark on the white viewer in light mode), not always light on black -->
  <div class="{ink} pointer-events-auto flex min-w-0 items-center gap-2" data-n5-viewer-back>
    <PhotoAction action={Close} />
    <!-- n5: when and where, beside «back» -->
    {#if desk && asset.hasMetadata}
      <div class="flex min-w-0 flex-col leading-tight" data-n5-viewer-title>
        <b class="truncate text-[13.5px]">{viewerWhen}</b>
        {#if viewerWhere}<span class="truncate text-[12px] opacity-70">{viewerWhere}</span>{/if}
      </div>
    {/if}
  </div>

  {#if asset.livePhotoVideoId}
    <button
      type="button"
      class="pointer-events-auto flex h-10 shrink-0 items-center px-1"
      data-n5-live-control
      title={motion.title}
      aria-label={motion.title}
      aria-pressed={assetViewerManager.isPlayingMotionPhoto}
      onclick={(event) => motion.onAction({ action: motion, event })}
    >
      <LiveBadge control playing={assetViewerManager.isPlayingMotionPhoto} />
    </button>
  {/if}
  <div
    class="{ink} pointer-events-auto flex min-w-0 items-center overflow-x-auto *:shrink-0"
    data-testid="asset-viewer-navbar-actions"
  >
    {#if assetViewerManager.isImageLoading}
      <Tooltip text={$t('loading')}>
        {#snippet child({ props })}
          <div {...props} role="status" aria-label={$t('loading')}>
            <LoadingDots class="me-1" />
          </div>
        {/snippet}
      </Tooltip>
    {/if}
    {#if desk}
      <!-- n5: favorite, add to album, share, download, show in photos,
           slideshow, info, edit, delete; zooming is the wheel's, copying and casting are in ⋯ -->
      <PhotoAction action={Actions.Favorite} active={false} />
      <PhotoAction action={Actions.Unfavorite} active />
      <PhotoAction action={Actions.AddToAlbum} />
      <PhotoAction action={Actions.Share} />
      <PhotoAction action={Actions.Offline} />
      <!-- (upstream's: the owner's download, and a shared link's that allows it) -->
      <PhotoAction action={Actions.SharedLinkDownload} />
      <PhotoAction action={Actions.ViewInTimeline} />
      <span class="n5-tool-split" aria-hidden="true"></span>
      <PhotoAction action={Actions.PlaySlideshow} />
      <PhotoAction action={Actions.Info} active={assetViewerManager.isShowDetailPanel} />
      <PhotoAction action={Actions.Edit} />
    {:else}
      <PhotoAction action={Actions.Share} />
      <PhotoAction action={Actions.Offline} />
      <PhotoAction action={Actions.SharedLinkDownload} />
      <PhotoAction action={Actions.Info} active={assetViewerManager.isShowDetailPanel} />
      <PhotoAction action={Actions.Favorite} active={false} />
      <PhotoAction action={Actions.Unfavorite} active />
      <PhotoAction action={Actions.Edit} />
    {/if}

    {#if isOwner}
      <PhotoAction action={Actions.Trash} />
      <PhotoAction action={Actions.PermanentlyDelete} />
    {/if}

    {#if !sharedLink}
      <ButtonContextMenu
        direction="left"
        align={desk ? 'bottom-right' : 'top-right'}
        offset={desk ? { x: -4, y: 11 } : undefined}
        color="secondary"
        title={$t('more')}
        icon={mdiDotsVertical}
      >
        <!-- (the ones on a computer's bar stay here too: what upstream's tests and habits look for) -->
        <ActionMenuItem action={Actions.PlaySlideshow} />
        {#if desk}
          <ActionMenuItem action={Actions.Copy} />
          <ActionMenuItem action={Cast} />
        {/if}

        <hr />
        <ActionMenuItem action={Actions.Download} />
        <ActionMenuItem action={Actions.DownloadOriginal} />
        <ActionMenuItem action={Actions.Restore} />

        <ActionMenuItem action={Actions.AddToAlbum} />
        <ActionMenuItem action={N5AddToCollection} />
        <ActionMenuItem action={Actions.RemoveFromAlbum} />

        <ActionMenuItem action={StackActions.AddUploads} />
        <ActionMenuItem action={StackActions.Unstack} />
        <ActionMenuItem action={StackActions.KeepThisDeleteOthers} />
        <ActionMenuItem action={StackActions.SetPrimaryAsset} />
        <ActionMenuItem action={StackActions.RemoveAsset} />

        {#if album}
          {const { SetCover } = $derived(getAlbumAssetActions($t, album, asset))}
          <ActionMenuItem action={SetCover} />
        {/if}
        {#if person}
          {const { SetFeaturedPhoto } = $derived(getPersonAssetActions($t, person, asset))}
          <ActionMenuItem action={SetFeaturedPhoto} />
        {/if}

        <hr />
        <ActionMenuItem action={Actions.SetProfilePicture} />
        <ActionMenuItem action={Actions.Archive} />
        <ActionMenuItem action={Actions.Unarchive} />
        <ActionMenuItem action={Actions.ViewInTimeline} />
        <ActionMenuItem action={Actions.ViewSimilar} />
        <ActionMenuItem action={Actions.Lock} />
        <ActionMenuItem action={Actions.Unlock} />

        <ActionMenuItem action={PlayOriginalVideo} disabled={publicConfig.ffmpeg.realtime.enabled} />

        {#if isOwner}
          <hr />
          <ActionMenuItem action={Actions.RefreshFacesJob} />
          <ActionMenuItem action={Actions.RefreshMetadataJob} />
          <ActionMenuItem action={Actions.RegenerateThumbnailJob} />
          <ActionMenuItem action={Actions.TranscodeVideoJob} />
        {/if}
      </ButtonContextMenu>
    {/if}
  </div>
</div>
