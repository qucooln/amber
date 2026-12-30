<script lang="ts" module>
  import { daylightIcons, type DaylightIconName } from '#lib/n5/theme/daylight-icons.ts';
  import {
    mdiAccountMultipleOutline,
    mdiArchiveOutline,
    mdiCheck,
    mdiChevronDown,
    mdiClockOutline,
    mdiClose,
    mdiCogOutline,
    mdiContentCopy,
    mdiDeleteOutline,
    mdiDockLeft,
    mdiDockRight,
    mdiFileUploadOutline,
    mdiFilmstripBoxMultiple,
    mdiFolderOutline,
    mdiHeartOutline,
    mdiHelpCircleOutline,
    mdiImageAlbum,
    mdiImageMultipleOutline,
    mdiImageOutline,
    mdiLinkVariant,
    mdiLockOutline,
    mdiMagnify,
    mdiMapMarkerOutline,
    mdiMapOutline,
    mdiMonitor,
    mdiMotionPlayOutline,
    mdiPlus,
    mdiSd,
    mdiStarOutline,
    mdiSwapVertical,
    mdiTagOutline,
    mdiToolboxOutline,
    mdiTrayArrowUp,
    mdiTune,
    mdiVideoOutline,
  } from '@mdi/js';

  const glyphs: Record<string, DaylightIconName> = {
    [mdiAccountMultipleOutline]: 'users-round',
    [mdiArchiveOutline]: 'archive',
    [mdiCheck]: 'check',
    [mdiChevronDown]: 'chevron-down',
    [mdiClockOutline]: 'clock-3',
    [mdiClose]: 'x',
    [mdiCogOutline]: 'settings',
    [mdiContentCopy]: 'copy',
    [mdiDeleteOutline]: 'trash-2',
    [mdiDockLeft]: 'panel-left-close',
    [mdiDockRight]: 'panel-right',
    [mdiFileUploadOutline]: 'file-video',
    [mdiFilmstripBoxMultiple]: 'clapperboard',
    [mdiFolderOutline]: 'folder',
    [mdiHeartOutline]: 'heart',
    [mdiHelpCircleOutline]: 'circle-help',
    [mdiImageAlbum]: 'gallery-vertical-end',
    [mdiImageMultipleOutline]: 'images',
    [mdiImageOutline]: 'image',
    [mdiLinkVariant]: 'link-2',
    [mdiLockOutline]: 'lock-keyhole',
    [mdiMagnify]: 'search',
    [mdiMapMarkerOutline]: 'map-pin',
    [mdiMapOutline]: 'map',
    [mdiMonitor]: 'monitor',
    [mdiMotionPlayOutline]: 'circle-dot-dashed',
    [mdiPlus]: 'plus',
    [mdiSd]: 'card-sim',
    [mdiStarOutline]: 'history',
    [mdiSwapVertical]: 'arrow-up-down',
    [mdiTagOutline]: 'tag',
    [mdiToolboxOutline]: 'wrench',
    [mdiTrayArrowUp]: 'upload',
    [mdiTune]: 'sliders-horizontal',
    [mdiVideoOutline]: 'video',
  };
</script>

<script lang="ts">
  let {
    icon,
    name,
    size,
    class: className,
  }: { icon: string; name?: DaylightIconName; size: string; class?: string } = $props();
  const path = $derived(daylightIcons[name ?? glyphs[icon]]);
</script>

<svg width={size} height={size} viewBox="0 0 24 24" class={className} aria-hidden="true" focusable="false">
  <path d={icon} fill="currentColor" />
  {#if path}
    <path
      class="daylight"
      d={path}
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
      fill="none"
    />
  {/if}
</svg>

<style>
  .daylight {
    display: none;
  }
  @media (min-width: 768px) {
    path:has(+ .daylight) {
      display: none;
    }
    .daylight {
      display: inline;
    }
  }
</style>
