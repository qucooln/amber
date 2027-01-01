<script lang="ts">
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import { librarySet } from '#lib/n5/library/library-set.svelte.ts';
  import { daylightIcons } from '#lib/n5/theme/daylight-icons.ts';
  import { onMount, tick } from 'svelte';
  import SaverRange from './SaverRange.svelte';
  import SaverRings from './SaverRings.svelte';
  import SaverVideo from './SaverVideo.svelte';
  import SaverWall from './SaverWall.svelte';
  import { loadSaver } from './saver-data.ts';
  import {
    emptyScope,
    playOrder,
    playWindow,
    readScope,
    ringSample,
    selectedItems,
    type SaverAlbum,
    type SaverPhoto,
    type SaverScope,
  } from './saver-types.ts';

  let { onExit, gallery }: { onExit: () => void; gallery?: { photos: SaverPhoto[]; albums: SaverAlbum[] } } = $props();
  const paths = {
    ring: 'M8 21a10 10 0 1 1 8 0M10 18a6.5 6.5 0 1 1 4 0M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
    wall: 'M3 3h7v10H3zM14 3h7v5h-7zM3 17h7v4H3zM14 12h7v9h-7z',
    x: daylightIcons.x,
    images: daylightIcons.images,
    back: daylightIcons['arrow-left'],
    maximize: 'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5',
    minimize: 'M3 8h5V3m13 5h-5V3M8 21v-5H3m13 5v-5h5',
    prev: 'M19 5 8 12l11 7zM5 5v14',
    next: 'M5 5l11 7-11 7zM19 5v14',
    pause: 'M6 4h3v16H6zM15 4h3v16h-3z',
    play: 'M6 4l13 8-13 8z',
    up: 'm6 15 6-6 6 6',
    left: 'm15 6-6 6 6 6',
    right: 'm9 6 6 6-6 6',
  };
  const intervals = [5, 10, 15, 30];
  const key = $derived(gallery ? undefined : 'amber.saver.' + authManager.user.id);
  let dialog: HTMLDialogElement;
  let panel: HTMLDivElement;
  let ring: ReturnType<typeof SaverRings> | undefined = $state.raw();
  let rangeButton: HTMLButtonElement;
  let backButton = $state<HTMLButtonElement>();
  let speedButton = $state<HTMLButtonElement>();
  let clock = $state<SVGCircleElement>();
  let all = $state.raw<SaverPhoto[]>([]);
  let albums = $state.raw<SaverAlbum[]>([]);
  let scope = $state.raw<SaverScope>(emptyScope());
  let queue = $state.raw<SaverPhoto[]>([]);
  let sample: SaverPhoto[] = [];
  let frames = $state.raw<{ wall: SaverPhoto[]; rings: SaverPhoto[] }>({ wall: [], rings: [] });
  let index = $state(0);
  let photo = $derived(queue[index]);
  let current = $derived(photo?.id ?? '');
  let mode = $state<'ring' | 'wall'>('ring');
  let seconds = $state(10);
  let originals = $state(false);
  const hasVideos = $derived(frames.wall.some((item) => item.video) || frames.rings.some((item) => item.video));
  let loading = $state(true);
  let failed = $state(false);
  let warning = $state(false);
  let manual = $state(false);
  let paused = $state(false);
  let asleep = $state(false);
  let range = $state(false);
  let speed = $state(false);
  let inspect = $state(false);
  let inspectPaused = $state(false);
  let hovered = $state(false);
  let fullscreen = $state(false);
  let hidden = $state(false);
  let stopped = $derived(paused || hidden || range || speed || inspect);
  const playback = $derived(!hidden && !range && !inspect);
  let canMove = $derived(queue.length > 1);
  const canPause = $derived(canMove || !!photo?.video);
  let fullLabel = $derived($n5t(fullscreen ? 'n5_saver_shrink' : 'n5_saver_expand'));
  let playLabel = $derived($n5t(paused ? 'n5_saver_resume' : 'n5_saver_pause'));
  let timer: ReturnType<typeof setTimeout>;
  let elapsed = 0;
  let cycle = $state(0);
  let request: AbortController | undefined;
  let leaving = false;
  let focusBefore: HTMLElement | null = null;

  function release() {
    ring?.release();
    hovered = false;
  }
  function wake() {
    clearTimeout(timer);
    asleep = false;
    timer = setTimeout(() => {
      if (range || speed || inspect || paused || !photo) return;
      release();
      asleep = true;
    }, 3200);
  }
  function reset() {
    cycle++;
    elapsed = 0;
    if (clock) clock.style.strokeDashoffset = '100';
  }
  function setSelection(items: SaverPhoto[]) {
    const id = current;
    const selection = selectedItems(items, scope);
    sample = ringSample(selection);
    const next = playOrder(selection);
    const start = Math.max(
      0,
      next.findIndex((item) => item.id === id),
    );
    queue = next;
    index = start;
    frames = playWindow(next, start, sample);
    reset();
    wake();
  }
  async function load() {
    if (gallery) {
      all = gallery.photos;
      albums = gallery.albums;
      loading = false;
      setSelection(all);
      return;
    }
    request?.abort();
    const controller = new AbortController();
    request = controller;
    loading = true;
    failed = false;
    const set = librarySet.result?.key;
    try {
      const result = await loadSaver(set, controller.signal, (items) => {
        if (mode === 'wall' && !controller.signal.aborted && !photo) setSelection(items);
      });
      if (controller.signal.aborted) return;
      all = result.photos;
      albums = result.albums;
      setSelection(all);
    } catch {
      if (controller.signal.aborted) return;
      failed = true;
      wake();
    } finally {
      if (!controller.signal.aborted) loading = false;
    }
  }
  function save(name: string, value: string) {
    if (!key) return;
    try {
      localStorage.setItem(key + '.' + name, value);
    } catch {
      warning = true;
    }
  }
  function closeRange() {
    range = false;
    wake();
    void tick().then(() => rangeButton?.focus({ preventScroll: true }));
  }
  function apply(next: SaverScope) {
    scope = next;
    warning = false;
    save('scope', JSON.stringify(next));
    setSelection(all);
    closeRange();
  }
  function changeMode(next: 'wall' | 'ring') {
    release();
    speed = false;
    mode = next;
    save('mode', mode);
    wake();
  }
  function go(next: number, byHand = true) {
    if (next < 0 || next >= queue.length) return;
    if (hovered) release();
    manual = byHand;
    const id = queue[next].id;
    if (frames.wall.every((item) => item.id !== id)) {
      frames = playWindow(queue, next, sample);
    }
    index = next;
    reset();
    if (byHand) wake();
  }
  const choose = (id: string) => go(queue.findIndex((p) => p.id === id));
  function move(direction: number, byHand = true) {
    if (!canMove) return;
    speed = false;
    go((index + direction + queue.length) % queue.length, byHand);
  }
  function openPhoto(id: string) {
    if (current !== id) choose(id);
    release();
    speed = false;
    focusBefore = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    inspectPaused = false;
    inspect = true;
    wake();
    void tick().then(() => backButton?.focus({ preventScroll: true }));
  }
  function back() {
    inspect = false;
    reset();
    wake();
    void tick().then(() => (focusBefore?.isConnected ? focusBefore : rangeButton)?.focus({ preventScroll: true }));
  }
  function escape() {
    if (range) closeRange();
    else if (speed) {
      speed = false;
      speedButton?.focus();
      wake();
    } else if (inspect) back();
    else onExit();
  }
  async function full() {
    try {
      if (document.fullscreenElement === panel) {
        leaving = true;
        await document.exitFullscreen();
      } else if (!document.fullscreenElement) {
        await panel.requestFullscreen();
      }
    } catch {
      leaving = false;
    }
    wake();
  }
  function keys(e: KeyboardEvent) {
    if (range || e.isComposing || e.metaKey || e.altKey || e.ctrlKey) return;
    e.stopPropagation();
    wake();
    if (e.key === 'Tab') return;
    const keyName = e.key.toLowerCase();
    if (!['escape', 'arrowleft', 'arrowright', '1', '2', ' ', 'f'].includes(keyName)) return;
    e.preventDefault();
    if (e.repeat) return;
    switch (keyName) {
      case 'escape': {
        escape();
        break;
      }
      case 'arrowleft': {
        move(-1);
        break;
      }
      case 'arrowright': {
        move(1);
        break;
      }
      case 'f': {
        void full();
        break;
      }
      case ' ': {
        if (inspect && photo?.video) {
          inspectPaused = !inspectPaused;
        } else if (!inspect && canPause) {
          speed = false;
          paused = !paused;
        }
        break;
      }
      case '1':
      case '2': {
        if (!inspect) changeMode(keyName === '1' ? 'ring' : 'wall');
      }
    }
  }

  onMount(() => {
    try {
      if (key) {
        if (localStorage.getItem(key + '.mode') === 'wall') mode = 'wall';
        originals = localStorage.getItem(key + '.originals') === '1';
        const interval = Number(localStorage.getItem(key + '.seconds'));
        if (intervals.includes(interval)) seconds = interval;
        scope = readScope(localStorage.getItem(key + '.scope'));
      }
    } catch {
      scope = { ...emptyScope(), manual: true };
      warning = true;
    }
    dialog.showModal();
    const changed = () => {
      const wasFull = fullscreen;
      fullscreen = document.fullscreenElement === panel;
      if (wasFull && !fullscreen && !leaving) escape();
      leaving = false;
      wake();
    };
    const visible = () => {
      hidden = document.hidden;
      if (!hidden) wake();
    };
    document.addEventListener('visibilitychange', visible);
    document.addEventListener('fullscreenchange', changed);
    if (document.fullscreenEnabled && !document.fullscreenElement) void full();
    void load();
    return () => {
      request?.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visible);
      document.removeEventListener('fullscreenchange', changed);
      if (document.fullscreenElement === panel) void document.exitFullscreen().catch(() => {});
      dialog.close();
    };
  });
  $effect(() => {
    if (stopped || hovered || !canMove) return;
    const version = cycle;
    const duration = seconds * 1000;
    const start = performance.now();
    const wait = Math.max(0, duration - elapsed);
    const handle = setTimeout(() => move(1, false), wait);
    const showClock = !asleep;
    let frame = 0;
    const paint = (now: number) => {
      if (!asleep && clock)
        clock.style.strokeDashoffset = String(100 - 100 * Math.min(1, (elapsed + now - start) / duration));
      frame = requestAnimationFrame(paint);
    };
    if (showClock) frame = requestAnimationFrame(paint);
    return () => {
      clearTimeout(handle);
      cancelAnimationFrame(frame);
      if (version === cycle) elapsed += performance.now() - start;
    };
  });
</script>

{#snippet icon(name: keyof typeof paths)}
  <svg class="glyph" aria-hidden="true" viewBox="0 0 24 24"><path d={paths[name]} /></svg>
{/snippet}

<svelte:window
  onkeydowncapture={(event) => {
    if (!range && event.target === document.body) keys(event);
  }}
/>
<dialog
  bind:this={dialog}
  data-n5-ring-saver
  aria-label={$n5t('n5_ring_saver')}
  oncancel={(e) => {
    e.preventDefault();
    escape();
  }}
  onpointermove={wake}
  onpointerdown={(e) => {
    if (speed && e.target instanceof Element && !e.target.closest('.speed,.speeds')) speed = false;
    wake();
  }}
  onkeydown={keys}
>
  <div bind:this={panel} class="screen" class:asleep data-mode={mode}>
    {#if photo}
      <div class="scene" inert={inspect} data-current={current} data-n5-saver-scene>
        {#key scope}
          {#if mode === 'ring'}
            <SaverRings
              bind:this={ring}
              photos={frames.rings}
              {originals}
              {current}
              {manual}
              {playback}
              paused={stopped}
              onChoose={choose}
              onOpen={openPhoto}
              onHover={(v) => (hovered = v)}
            />
          {:else}
            <SaverWall
              photos={frames.wall}
              {originals}
              {current}
              {manual}
              {playback}
              paused={stopped}
              onChoose={choose}
              onOpen={openPhoto}
            />
          {/if}
        {/key}
      </div>
    {/if}
    {#if !photo || failed || warning}
      <div class="message" class:notice={!!photo} role="status">
        {#if failed}
          {$n5t('n5_saver_failed')}
          <button type="button" class="glass" onclick={() => void load()}>{$n5t('n5_import_retry')}</button>
        {:else if !photo}
          {loading ? $n5t('n5_desk_loading') : $n5t('n5_saver_empty')}
        {:else if warning}
          {$n5t('n5_saver_unsaved')}
          <button type="button" onclick={() => (warning = false)} aria-label={$n5t('n5_nav_back')}>
            {@render icon('x')}
          </button>
        {/if}
      </div>
    {/if}
    <div class="chrome top" inert={inspect}>
      <div class="brand"><img src="/icon.svg" alt="" />Amber</div>
      <div class="switch glass" role="group" aria-label={$n5t('n5_saver_layout')}>
        {#each ['ring', 'wall'] as layout (layout)}
          {const label = $derived(layout === 'ring' ? $n5t('n5_lens_rings') : $n5t('n5_saver_wall'))}
          <button
            type="button"
            data-n5-saver-mode={layout}
            aria-pressed={mode === layout}
            title={label + (layout === 'ring' ? '  1' : '  2')}
            onclick={() => changeMode(layout === 'ring' ? 'ring' : 'wall')}
          >
            {@render icon(layout === 'ring' ? 'ring' : 'wall')}{label}
          </button>
        {/each}
      </div>
      <div class="actions">
        <button
          type="button"
          class="glass scope"
          data-n5-saver-range-button
          class:filtered={queue.length !== all.length}
          aria-label={$n5t('n5_saver_range')}
          title={$n5t('n5_saver_range')}
          aria-haspopup="dialog"
          bind:this={rangeButton}
          disabled={loading || failed || all.length === 0}
          onclick={() => {
            release();
            range = true;
            speed = false;
            wake();
          }}
        >
          {@render icon('images')}<span>{$n5t('n5_saver_range')}</span>
          <b>{loading ? '…' : queue.length.toLocaleString()}</b>
        </button>
        {#if document.fullscreenEnabled}
          <button
            type="button"
            class="glass full"
            title={fullLabel + '  F'}
            aria-label={fullLabel}
            onclick={() => void full()}
          >
            {@render icon(fullscreen ? 'minimize' : 'maximize')}
          </button>
        {/if}
        <button
          type="button"
          class="glass exit"
          title={$n5t('n5_ring_exit')}
          aria-label={$n5t('n5_ring_exit')}
          data-n5-ring-saver-exit
          onclick={onExit}
        >
          {@render icon('x')}<span>{$n5t('n5_ring_exit')}</span><kbd>Esc</kbd>
        </button>
      </div>
    </div>
    {#if photo}
      <div class="chrome bottom" inert={inspect}>
        <div class="transport glass">
          <button
            type="button"
            disabled={!canMove}
            data-n5-saver-prev
            title={$n5t('n5_saver_previous') + '  ←'}
            aria-label={$n5t('n5_saver_previous')}
            onclick={() => move(-1)}
          >
            {@render icon('prev')}
          </button>
          <button
            type="button"
            disabled={!canPause}
            class="play"
            data-n5-saver-pause
            aria-pressed={paused}
            title={playLabel}
            aria-label={playLabel}
            onclick={() => {
              paused = !paused;
              wake();
            }}
          >
            <svg viewBox="0 0 40 40" class="clock" aria-hidden="true">
              <circle r="18" cx="20" cy="20" pathLength="100" /><circle
                class="elapsed"
                bind:this={clock}
                r="18"
                cx="20"
                cy="20"
                pathLength="100"
              />
            </svg>
            {@render icon(paused ? 'play' : 'pause')}
          </button>
          <button
            type="button"
            disabled={!canMove}
            data-n5-saver-next
            title={$n5t('n5_saver_next') + '  →'}
            aria-label={$n5t('n5_saver_next')}
            onclick={() => move(1)}
          >
            {@render icon('next')}
          </button>
          <div class="divider"></div>
          <button
            type="button"
            disabled={!canMove}
            bind:this={speedButton}
            class="speed"
            aria-expanded={speed}
            title={$n5t('n5_saver_interval')}
            onclick={() => {
              speed = !speed;
              wake();
            }}
          >
            {$n5t('n5_saver_seconds', { count: seconds })}{@render icon('up')}
          </button>
          {#if hasVideos && !gallery}
            <div class="divider"></div>
            <button
              type="button"
              class="originals"
              data-n5-saver-originals
              aria-pressed={originals}
              title={$n5t('n5_saver_originals_hint')}
              onclick={() => {
                originals = !originals;
                save('originals', originals ? '1' : '0');
                wake();
              }}
            >
              {$n5t('n5_saver_originals')}
            </button>
          {/if}
        </div>
        {#if speed}
          <div class="glass speeds">
            {#each intervals as count (count)}
              <button
                type="button"
                aria-pressed={count === seconds}
                onclick={() => {
                  seconds = count;
                  save('seconds', String(count));
                  speed = false;
                  reset();
                  wake();
                  speedButton?.focus();
                }}
              >
                {$n5t('n5_saver_seconds', { count })}
              </button>
            {/each}
          </div>
        {/if}
      </div>
      {#if inspect}
        <div class="inspect" data-n5-saver-inspect>
          <button type="button" class="back glass" bind:this={backButton} onclick={back}>
            {@render icon('back')}{$n5t('n5_saver_back')}
          </button>
          <figure>
            <div class="media">
              <img
                alt={photo.date}
                src={photo.preview}
                onerror={(e) => {
                  if (e.currentTarget.getAttribute('src') !== photo.src) e.currentTarget.setAttribute('src', photo.src);
                }}
              />
              {#if photo.video && !hidden}
                <SaverVideo {photo} paused={inspectPaused} contain primary />
              {/if}
            </div>
            <figcaption>
              {[photo.city, photo.country, photo.date.replaceAll('-', '.'), photo.time]
                .filter(Boolean)
                .join('\u{3000}')}
            </figcaption>
          </figure>
          <button
            type="button"
            class="left glass"
            disabled={!canMove}
            title={$n5t('n5_saver_previous')}
            aria-label={$n5t('n5_saver_previous')}
            onclick={() => move(-1)}
          >
            {@render icon('left')}
          </button>
          <button
            type="button"
            class="right glass"
            disabled={!canMove}
            title={$n5t('n5_saver_next')}
            aria-label={$n5t('n5_saver_next')}
            onclick={() => move(1)}
          >
            {@render icon('right')}
          </button>
        </div>
      {/if}
    {/if}
    {#if range}
      <SaverRange favorites={!gallery} {scope} items={all} {albums} onApply={apply} onClose={closeRange} />
    {/if}
  </div>
</dialog>

<style>
  dialog,
  .screen,
  .scene,
  .inspect {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    max-width: none;
    max-height: none;
    padding: 0;
    overflow: hidden;
    border: 0;
    isolation: isolate;
  }
  dialog {
    position: fixed;
  }
  dialog,
  .screen {
    color-scheme: dark;
    --ink: #faf9f6;
    --accent: #f1b862;
    --muted: #a7aaac;
    --line: #ffffff26;
    --inset: clamp(16px, 2vw, 38px);
    font:
      14px/1.35 -apple-system,
      BlinkMacSystemFont,
      'Segoe UI',
      'PingFang SC',
      'Microsoft Yahei',
      sans-serif;
    color: var(--ink);
    background: #101112;
    user-select: none;
    overscroll-behavior: none;
  }
  .scene {
    background: #111315;
  }
  button:disabled {
    cursor: default;
    opacity: 0.48;
  }
  .scope {
    padding: 0 12px;
  }
  .scope b {
    font-weight: 500;
    font-size: 11px;
    color: #ffffffbd;
    font-variant-numeric: tabular-nums;
    padding: 2px 6px;
    border-radius: 20px;
    background: #ffffff14;
  }
  .scope.filtered b {
    color: var(--accent);
  }
  .message {
    position: absolute;
    inset: 50% auto auto 50%;
    transform: translate(-50%, -50%);
    display: flex;
    align-items: center;
    gap: 12px;
    color: #dedede;
  }
  .message.notice {
    top: 18%;
    background: #141516e0;
    padding: 10px 14px;
    border-radius: 22px;
    z-index: 2;
  }
  .message button {
    padding: 6px 10px;
    border-radius: 18px;
  }
  button {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    gap: 8px;
    font: inherit;
    font-size: 13px;
    font-weight: 500;
    color: inherit;
    appearance: none;
    background: transparent;
    border: 0;
    cursor: pointer;
    padding: 0;
    white-space: nowrap;
    touch-action: manipulation;
    transition:
      background-color 0.22s,
      color 0.22s,
      transform 0.22s,
      opacity 0.22s;
  }
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  button:active {
    transform: scale(0.95);
  }
  .glyph {
    width: 17px;
    height: 17px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .chrome {
    position: absolute;
    z-index: 3;
    display: flex;
    pointer-events: none;
    align-items: center;
    opacity: 1;
    transition:
      opacity 0.48s,
      transform 0.48s;
  }
  .chrome > * {
    pointer-events: auto;
  }
  .glass {
    background: rgba(21, 22, 22, 0.69);
    border: 1px solid var(--line);
    box-shadow:
      0 4px 18px #0002,
      inset 0 1px 0 #ffffff09;
    backdrop-filter: blur(22px) saturate(1.28);
    -webkit-backdrop-filter: blur(22px) saturate(1.28);
  }
  .top {
    left: 0;
    right: 0;
    top: 0;
    padding: max(env(safe-area-inset-top), var(--inset)) var(--inset) 0;
    justify-content: space-between;
  }
  .top::before,
  .bottom::before {
    content: '';
    position: absolute;
    inset: 0 0 -100%;
    background: linear-gradient(#05060675, transparent);
    z-index: -1;
    pointer-events: none;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 650;
    font-size: 23px;
    letter-spacing: -1px;
    text-shadow: 0 1px 12px #0009;
  }
  .top .brand {
    pointer-events: none;
  }
  .brand img {
    width: 35px;
    height: 35px;
    filter: drop-shadow(0 2px 7px #0004);
  }
  .switch,
  .actions,
  .transport {
    display: flex;
    align-items: center;
    gap: 3px;
  }
  .switch {
    padding: 4px;
    border-radius: 25px;
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
  }
  .switch button {
    height: 34px;
    border-radius: 19px;
    padding: 0 16px;
    color: #ffffffc9;
    letter-spacing: 0.02em;
  }
  .switch [aria-pressed='true'] {
    background: rgba(255, 255, 255, 0.158);
    box-shadow:
      inset 0 0 0 0.5px #ffffff12,
      0 1px 6px #0002;
    color: #fff;
    font-weight: 580;
  }
  .switch [aria-pressed='true'] .glyph {
    color: #ffcb79;
  }
  .actions {
    gap: 10px;
  }
  .actions button,
  .inspect button {
    border-radius: 24px;
    height: 40px;
  }
  .full {
    width: 40px;
  }
  .exit {
    padding: 0 14px 0 10px;
    gap: 6px;
  }
  .exit .glyph {
    width: 16px;
  }
  kbd {
    font: inherit;
    color: #ffffffa8;
    font-size: 11px;
    margin-left: 4px;
  }
  .bottom {
    bottom: 0;
    left: 0;
    right: 0;
    justify-content: center;
    padding: 0 0 max(var(--inset), env(safe-area-inset-bottom));
  }
  .bottom::before {
    inset: -85% 0 0;
    background: linear-gradient(transparent, #05060654);
  }
  .transport {
    border-radius: 36px;
    padding: 6px 8px;
    gap: 4px;
  }
  .transport button {
    width: 38px;
    height: 38px;
    border-radius: 50%;
  }
  .transport .glyph {
    width: 19px;
    height: 19px;
  }
  .play {
    width: 40px;
    height: 40px;
  }
  .play .glyph {
    width: 17px;
    height: 17px;
    fill: currentColor;
  }
  .clock {
    width: 40px;
    position: absolute;
    inset: 0;
    transform: rotate(-90deg);
  }
  .clock circle {
    stroke: #ffffff38;
    stroke-width: 1.5;
    fill: none;
  }
  .clock circle.elapsed {
    stroke: var(--accent);
    stroke-dasharray: 100;
    stroke-dashoffset: 100;
    stroke-linecap: round;
  }
  .divider {
    height: 18px;
    width: 1px;
    background: #ffffff38;
    margin: 0 3px 0 5px;
  }
  .transport .originals,
  .transport .speed {
    width: auto;
    padding: 0 9px;
    gap: 6px;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    border-radius: 20px;
    height: 34px;
  }
  .transport .originals[aria-pressed='true'] {
    color: var(--accent);
    background: #ffffff17;
  }
  .speed .glyph {
    width: 14px;
    height: 14px;
    transition: transform 0.26s;
  }
  .speed[aria-expanded='true'] .glyph {
    transform: rotate(180deg);
  }
  .speeds {
    position: absolute;
    left: calc(50% + 12px);
    bottom: calc(100% + 8px);
    width: 106px;
    border-radius: 16px;
    padding: 5px;
  }
  .speeds button {
    display: flex;
    width: 100%;
    height: 34px;
    justify-content: flex-start;
    padding-left: 14px;
    border-radius: 11px;
    gap: 15px;
  }
  .speeds button[aria-pressed='true'] {
    color: #ffd391;
    background: #ffffff12;
  }
  .speeds button[aria-pressed='true']::after {
    content: '';
    position: absolute;
    right: 15px;
    top: 13px;
    width: 9px;
    height: 5px;
    transform: rotate(-45deg);
    border: solid currentColor;
    border-width: 0 0 1.6px 1.6px;
  }
  .screen.asleep .chrome {
    opacity: 0;
  }
  .screen.asleep .top {
    transform: translateY(-7px);
  }
  .screen.asleep .bottom {
    transform: translateY(7px);
  }
  .screen.asleep .chrome * {
    pointer-events: none;
  }
  .screen.asleep,
  .screen.asleep :global(*) {
    cursor: none !important;
  }
  .inspect {
    background: #0d0e0f;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 5;
    animation: reveal 0.32s;
  }
  @keyframes reveal {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  .inspect figure {
    width: calc(100% - 132px);
    height: calc(100% - 150px);
    display: flex;
    flex-direction: column;
    align-items: center;
    margin: 0;
    gap: 15px;
  }
  .inspect .media {
    position: relative;
    width: 100%;
    flex: 1;
    min-height: 0;
  }
  .inspect img {
    display: block;
    object-fit: contain;
    width: 100%;
    height: 100%;
    min-height: 0;
  }
  .inspect figcaption {
    font-size: 13px;
    color: #d2d2d2;
    letter-spacing: 0.02em;
    text-align: center;
  }
  .inspect button {
    position: absolute;
    z-index: 1;
  }
  .back {
    top: 20px;
    left: 20px;
    padding: 0 14px;
  }
  .left,
  .right {
    width: 40px;
    left: 18px;
    top: calc(50% - 20px);
  }
  .right {
    left: auto;
    right: 18px;
  }
  @media (hover: hover) {
    .glass button:not([aria-pressed='true']):hover {
      background: #ffffff14;
      color: #fff;
    }
    button.glass:hover {
      background: rgba(54, 54, 54, 0.82);
    }
  }
  @media (max-width: 710px) {
    .top .brand {
      font-size: 0;
    }
    .exit span,
    kbd {
      display: none;
    }
    .exit,
    .full {
      width: 35px;
      height: 35px;
      padding: 0;
    }
    .actions {
      gap: 5px;
    }
    .switch button {
      font-size: 12px;
      height: 30px;
      padding: 0 11px;
      gap: 6px;
    }
    .switch .glyph {
      width: 15px;
      height: 15px;
    }
    .top {
      padding-left: 12px;
      padding-right: 12px;
    }
    .inspect figure {
      width: 100%;
      height: calc(100% - 180px);
    }
    .left,
    .right {
      bottom: 22px;
      top: auto;
      left: calc(50% - 52px);
    }
    .right {
      left: auto;
      right: calc(50% - 52px);
    }
    .speeds {
      left: 50%;
    }
    .transport {
      gap: 1px;
    }
  }
  @media (max-width: 1130px) {
    .scope span,
    kbd {
      display: none;
    }
  }
  @media (max-width: 930px) {
    .exit span,
    .scope b {
      display: none;
    }
    .exit,
    .scope,
    .full {
      padding: 0;
      width: 38px;
      height: 38px;
    }
    .actions {
      gap: 5px;
    }
    .brand {
      font-size: 0;
    }
  }
  @media (max-width: 600px) {
    .top .brand {
      display: none;
    }
    .top .switch {
      left: 12px;
      transform: none;
    }
    .top {
      justify-content: flex-end;
    }
  }
  @media (max-width: 400px) {
    .full {
      display: none;
    }
    .switch button {
      padding: 0 8px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .chrome,
    button,
    .inspect {
      animation: none;
      transition: none;
    }
  }
</style>
