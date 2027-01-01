<script lang="ts">
  import { n5t } from '#lib/n5/i18n.ts';
  import RingSaver from '#lib/n5/lens/RingSaver.svelte';
  import type { SaverPhoto } from '#lib/n5/lens/saver-types.ts';
  import { daylightIcons } from '#lib/n5/theme/daylight-icons.ts';
  import { onDestroy } from 'svelte';
  import { t } from 'svelte-i18n';
  import ViewerRings from './ViewerRings.svelte';
  import {
    AccessChanged,
    downloadArchive,
    forScreensaver,
    groupPhotos,
    originalUrl,
    type Collection,
    type Viewer,
  } from './gallery.ts';

  let {
    viewer,
    collection,
    saver,
    onSaver,
    onExit,
    onLogout,
    onDenied,
  }: {
    viewer: Viewer;
    collection: Collection;
    saver: boolean;
    onSaver: () => void;
    onExit: () => void;
    onLogout: () => void;
    onDenied: () => void;
  } = $props();
  const levels = ['rings', 'year', 'month', 'day'] as const;
  type Level = (typeof levels)[number];
  let level = $state<Level>('day');
  let album = $state('');
  let prefix = $state('');
  let pageSize = $state(120);
  let selected = $state.raw<Set<string>>(new Set());
  let selecting = $state(false);
  let busy = $state(false);
  let failed = $state(false);
  let mediaError = $state(false);
  let opened = $state(-1);
  let list: HTMLElement;
  const requests = new AbortController();
  const canZip = $derived(viewer.flags.downloadArchive && viewer.flags.downloadOriginal);
  const photos = $derived(
    collection.photos.filter((photo) => (!album || photo.albums.includes(album)) && photo.date.startsWith(prefix)),
  );
  const subset = $derived({
    photos: photos.map((photo) => forScreensaver(photo)),
    albums: collection.albums.filter((a) => !album || a.id === album),
  });
  const groups = $derived.by(() => {
    const size = level === 'year' ? 4 : level === 'month' ? 7 : 10;
    return groupPhotos(level === 'day' ? photos.slice(0, pageSize) : photos, size);
  });
  const photo = $derived(photos[opened]);
  const file = $derived(photo ? originalUrl(viewer, photo.id) : undefined);
  const title = $derived(collection.albums.find((a) => a.id === album)?.name ?? $n5t('n5_range_all_items'));
  const icons = {
    ...daylightIcons,
    logout: 'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',
    previous: 'm15 6-6 6 6 6',
    next: 'm9 6 6 6-6 6',
  };
  onDestroy(() => requests.abort());
  function selectLevel(next: Level, key = '') {
    level = next;
    prefix = key;
    pageSize = 120;
    selecting = false;
    failed = false;
    selected = new Set();
    list?.scrollTo(0, 0);
  }
  function viewAlbum(id: string) {
    album = id;
    selectLevel(level);
  }
  function open(item: SaverPhoto) {
    if (!selecting) {
      mediaError = false;
      opened = photos.indexOf(item);
      return;
    }
    if (selected.has(item.id)) selected = new Set([...selected].filter((id) => id !== item.id));
    else if (selected.size < 500) selected = new Set([...selected, item.id]);
  }
  function step(delta: number) {
    mediaError = false;
    opened = (opened + delta + photos.length) % photos.length;
  }
  function keyboard(e: KeyboardEvent) {
    if (saver || !photo) return;
    switch (e.key) {
      case 'ArrowLeft': {
        step(-1);
        break;
      }
      case 'ArrowRight': {
        step(1);
        break;
      }
      case 'Escape': {
        opened = -1;
      }
    }
  }
  async function archive() {
    busy = true;
    failed = false;
    try {
      await downloadArchive(viewer, [...selected], requests.signal);
    } catch (error) {
      if (error instanceof AccessChanged) onDenied();
      else failed = true;
    } finally {
      busy = false;
    }
  }
  function dialog(node: HTMLDialogElement) {
    node.showModal();
    return () => node.close();
  }
  function release(video: HTMLVideoElement) {
    return () => {
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }
</script>

<svelte:window onkeydown={keyboard} />
{#snippet icon(name: keyof typeof icons)}
  <svg aria-hidden="true" viewBox="0 0 24 24"><path d={icons[name]} /></svg>
{/snippet}
<header>
  <div class="brand"><img src="/icon.svg" alt="" />Amber</div>
  <div class="modes" role="group" aria-label={$n5t('n5_lens_levels')}>
    {#each levels as value (value)}
      <button type="button" aria-pressed={level === value} onclick={() => selectLevel(value)}>
        {$n5t(`n5_lens_${value}` as const)}
      </button>
    {/each}
  </div>
  <div class="actions">
    {#if viewer.flags.useScreensaver}
      <button
        type="button"
        class="saver"
        aria-label={$n5t('n5_ring_saver')}
        disabled={photos.length === 0}
        onclick={onSaver}
      >
        {@render icon('monitor')}<span>{$n5t('n5_ring_saver')}</span>
      </button>
    {/if}
    <span class="username">{viewer.name}</span>
    <button type="button" aria-label={$t('sign_out')} title={$t('sign_out')} onclick={onLogout}>
      {@render icon('logout')}
    </button>
  </div>
</header>
<div class="workspace">
  <aside>
    <button type="button" aria-pressed={!album} onclick={() => viewAlbum('')}>
      {@render icon('images')}{$n5t('n5_range_all_items')}
    </button>
    {#if collection.albums.length > 0}
      <h2>{$n5t('n5_nav_albums')}</h2>
      {#each collection.albums as a (a.id)}
        <button type="button" aria-pressed={album === a.id} onclick={() => viewAlbum(a.id)}>
          {@render icon('images')}<span>{a.name}</span>
        </button>
      {/each}
    {/if}
  </aside>
  <main>
    <div class="toolbar">
      <h1>{title}</h1>
      <select aria-label={$n5t('n5_nav_albums')} value={album} onchange={(e) => viewAlbum(e.currentTarget.value)}>
        <option value="">{$n5t('n5_range_all_items')}</option>
        {#each collection.albums as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
      </select>
      {#if prefix}
        <button type="button" class="filter" onclick={() => selectLevel(level)}>{prefix} {@render icon('x')}</button>
      {/if}
      <small>{$n5t('n5_items', { count: photos.length.toLocaleString() })}</small>
      {#if canZip && photos.length > 0}
        <div class="actions">
          {#if selecting}
            <button type="button" class="saver" disabled={selected.size === 0 || busy} onclick={() => void archive()}>
              {@render icon('download')}{$n5t('n5_gallery_zip')} ({selected.size})
            </button>
            <button type="button" disabled={busy} onclick={() => selectLevel(level, prefix)}>{$t('cancel')}</button>
          {:else}
            <button
              type="button"
              onclick={() => {
                if (level !== 'day') selectLevel('day', prefix);
                selecting = true;
              }}
            >
              {@render icon('check')}{$t('select')}
            </button>
          {/if}
        </div>
      {/if}
    </div>
    {#if selecting}
      <div class="select-toolbar">
        <button
          type="button"
          onclick={() => (selected = selected.size > 0 ? new Set() : new Set(photos.slice(0, 500).map((p) => p.id)))}
        >
          {selected.size > 0 ? $n5t('n5_range_clear') : $n5t('n5_range_select_all')}
        </button>
        {#if failed}<span role="alert">{$n5t('n5_gallery_error')}</span>
        {:else if photos.length > 500}<small>{$n5t('n5_gallery_limit')}</small>{/if}
      </div>
    {/if}
    <div class="timeline" bind:this={list}>
      {#if photos.length === 0}
        <div class="empty">{@render icon('images')}{$n5t('n5_gallery_empty')}</div>
      {:else if level === 'rings'}
        <ViewerRings {photos} onOpen={open} onYear={(year) => selectLevel('month', String(year))} />
      {:else if level === 'day'}
        {#each groups as [date, items] (date)}
          <section>
            <h2>{date.replaceAll('-', '.')}</h2>
            <div class="grid-items">
              {#each items as item (item.id)}
                <button
                  type="button"
                  aria-label={[item.city, item.date, item.time].filter(Boolean).join(' ')}
                  aria-pressed={selecting ? selected.has(item.id) : undefined}
                  class="tile"
                  onclick={() => open(item)}
                >
                  <img src={item.src} loading="lazy" decoding="async" alt="" />
                  {#if item.video}<span class="video">{@render icon('video')}</span>{/if}
                  {#if selecting}<span class="mark">
                      {#if selected.has(item.id)}{@render icon('check')}{/if}
                    </span>{/if}
                </button>
              {/each}
            </div>
          </section>
        {/each}
        {#if pageSize < photos.length}<button type="button" class="more" onclick={() => (pageSize += 120)}>
            {$t('load_more')}
          </button>{/if}
      {:else}
        <div class="grid-items periods">
          {#each groups as [date, items] (date)}
            <button type="button" class="tile" onclick={() => selectLevel(level === 'year' ? 'month' : 'day', date)}>
              <img src={items[0].preview} loading="lazy" decoding="async" alt="" />
              <span class="caption">
                <b>{date.replaceAll('-', '.')}</b>{$n5t('n5_items', { count: items.length.toLocaleString() })}
              </span>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </main>
</div>
{#if photo}
  <dialog {@attach dialog} aria-label={photo.date} oncancel={() => (opened = -1)}>
    <div class="photo-actions">
      <button type="button" aria-label={$t('close')} onclick={() => (opened = -1)}>{@render icon('x')}</button>
      {#if file}
        <a href={file} download data-sveltekit-reload>{@render icon('download')}{$t('download_original')}</a>
      {/if}
    </div>
    <div class="media">
      {#key photo.id}
        {#if photo.viewer?.playback && !mediaError}
          <video
            controls
            autoplay
            playsinline
            controlslist="nodownload"
            poster={photo.preview}
            src={photo.viewer.playback}
            onerror={() => (mediaError = true)}
            {@attach release}
          >
            <track kind="captions" />
          </video>
        {:else}
          <img
            src={photo.preview}
            alt={photo.date}
            onerror={(e) => {
              if (e.currentTarget.getAttribute('src') !== photo.src) e.currentTarget.setAttribute('src', photo.src);
            }}
          />
        {/if}
      {/key}
    </div>
    <div class="transport">
      <button type="button" disabled={photos.length < 2} aria-label={$t('previous')} onclick={() => step(-1)}>
        {@render icon('previous')}
      </button>
      <div>
        {photo.city}
        {photo.date}
        {photo.time}
        {#if photo.video && (!photo.viewer?.playback || mediaError)}<br />{$n5t('n5_gallery_preview')}{/if}
      </div>
      <button type="button" disabled={photos.length < 2} aria-label={$t('next')} onclick={() => step(1)}>
        {@render icon('next')}
      </button>
    </div>
  </dialog>
{/if}
{#if saver && viewer.flags.useScreensaver && photos.length > 0}
  <RingSaver gallery={subset} {onExit} />
{/if}

<style>
  header,
  .brand,
  .actions,
  .modes,
  .toolbar,
  .select-toolbar,
  button,
  a,
  .photo-actions,
  .transport {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  header {
    padding: 15px 22px;
    border-bottom: 1px solid var(--line);
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    background: var(--surface);
  }
  .brand {
    font-size: 24px;
    font-weight: 700;
    letter-spacing: -1px;
  }
  .brand img {
    width: 35px;
    height: 35px;
  }
  button,
  a,
  select {
    border-radius: 9px;
    cursor: pointer;
    font-weight: 500;
    padding: 9px 11px;
    justify-content: center;
  }
  button:not(.tile):hover,
  button[aria-pressed='true'],
  button.saver,
  .filter {
    background: var(--tint);
    color: var(--accent);
  }
  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  :focus-visible {
    outline: 2px solid #d69b45;
    outline-offset: 1px;
  }
  .modes {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 3px;
    gap: 2px;
  }
  .modes button {
    min-width: 60px;
    padding: 6px 13px;
  }
  .modes button[aria-pressed='true'] {
    background: var(--surface);
    box-shadow: 0 1px 4px #1112;
    font-weight: 650;
  }
  svg {
    width: 18px;
    height: 18px;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    fill: none;
    flex: none;
  }
  .actions {
    margin-left: auto;
    gap: 5px;
    min-width: 0;
  }
  .username {
    color: var(--muted);
    margin-left: 12px;
    max-width: 10em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .workspace {
    flex: 1;
    min-height: 0;
    display: flex;
  }
  aside {
    width: clamp(190px, 18vw, 300px);
    padding: 22px 14px;
    overflow: auto;
    border-right: 1px solid var(--line);
  }
  aside button {
    width: 100%;
    justify-content: flex-start;
    gap: 11px;
    margin-bottom: 3px;
    text-align: left;
  }
  aside span,
  h1 {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  aside h2 {
    font-size: 13px;
    color: var(--muted);
    padding: 20px 10px 10px;
  }
  main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    background: var(--surface);
  }
  .toolbar,
  .select-toolbar {
    padding: 18px 26px;
    flex-wrap: wrap;
  }
  .toolbar h1 {
    font-size: 23px;
    font-weight: 640;
    letter-spacing: -0.02em;
    max-width: 55%;
  }
  .toolbar small {
    color: var(--muted);
    font-size: 13px;
  }
  .select-toolbar {
    padding-top: 0;
  }
  select {
    display: none;
  }
  .timeline {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 0 26px 22px;
  }
  .grid-items {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 6px;
  }
  .periods {
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 12px;
  }
  .tile {
    position: relative;
    padding: 0;
    aspect-ratio: 1.1;
    border-radius: 9px;
    background: var(--paper);
    overflow: hidden;
  }
  .tile[aria-pressed='true'] {
    outline: 3px solid #e7ad55;
    outline-offset: -3px;
  }
  .tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.22s;
  }
  @media (hover: hover) and (prefers-reduced-motion: no-preference) {
    .tile:hover img {
      transform: scale(1.04);
    }
  }
  .periods .tile {
    aspect-ratio: 1.45;
  }
  section {
    padding-bottom: 16px;
  }
  section h2 {
    font-weight: 580;
    margin: 5px 0 11px;
  }
  .mark,
  .video {
    position: absolute;
    right: 8px;
    bottom: 8px;
    padding: 3px;
    background: #0006;
    color: #fff;
    border-radius: 6px;
  }
  .mark {
    top: 8px;
    left: 8px;
    bottom: auto;
    right: auto;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 1.5px solid #fff;
    border-radius: 50%;
  }
  .tile[aria-pressed='true'] .mark {
    background: #ad6814;
  }
  .caption {
    position: absolute;
    inset: auto 0 0;
    color: white;
    text-align: left;
    display: grid;
    padding: 13% 17px 12px;
    background: linear-gradient(transparent, #111b);
    font-size: 13px;
  }
  .caption b {
    font-size: 22px;
    font-weight: 600;
  }
  .empty,
  .more {
    margin: 30px auto;
    text-align: center;
    color: var(--muted);
  }
  .empty {
    display: grid;
    justify-items: center;
    gap: 12px;
    padding-top: 12vh;
  }
  .empty svg {
    width: 34px;
    height: 34px;
  }
  .more {
    background: var(--paper);
  }
  dialog[open] {
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    max-width: none;
    max-height: none;
    width: 100vw;
    height: 100dvh;
    background: #121315;
    color: white;
  }
  .photo-actions,
  .transport {
    padding: 10px 14px;
    justify-content: space-between;
    text-align: center;
  }
  .media {
    min-height: 0;
    display: grid;
    place-items: center;
  }
  .media img,
  video {
    width: 100%;
    height: 100%;
    object-fit: contain;
    min-height: 0;
  }
  .photo-actions a:hover {
    background: #ffffff20;
  }
  @media (max-width: 910px) {
    header {
      display: flex;
      flex-wrap: wrap;
      padding: 12px 16px;
    }
    .brand {
      font-size: 21px;
    }
    .brand img {
      width: 29px;
      height: 29px;
    }
    .actions {
      gap: 0;
    }
    .username {
      display: none;
    }
    .modes {
      order: 3;
      width: 100%;
    }
    .modes button {
      min-width: 0;
      flex: 1;
      padding: 7px;
    }
    aside,
    h1 {
      display: none;
    }
    select {
      display: block;
      max-width: 50%;
      background: var(--paper);
      text-overflow: ellipsis;
    }
    .toolbar,
    .select-toolbar {
      padding: 10px 12px;
    }
    .toolbar small {
      display: none;
    }
    .timeline {
      padding: 0 12px 20px;
    }
    .grid-items {
      grid-template-columns: repeat(auto-fill, minmax(119px, 1fr));
      gap: 4px;
    }
    .periods {
      grid-template-columns: repeat(auto-fill, minmax(155px, 1fr));
      gap: 8px;
    }
  }
  @media (max-width: 520px) {
    .grid-items {
      grid-template-columns: repeat(3, 1fr);
    }
    .periods {
      grid-template-columns: repeat(2, 1fr);
    }
    .periods .tile {
      aspect-ratio: 1.05;
    }
    .tile {
      border-radius: 5px;
    }
    .caption {
      padding: 18% 10px 9px;
      font-size: 12px;
    }
    .caption b {
      font-size: 18px;
    }
  }
</style>
