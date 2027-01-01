<script lang="ts">
  import { n5t, type N5Message } from '#lib/n5/i18n.ts';
  import { Route } from '#lib/route.ts';
  import { onMount } from 'svelte';
  import { t } from 'svelte-i18n';
  import Gallery from './Gallery.svelte';
  import {
    AccessChanged,
    authenticateViewer,
    listViewer,
    logoutViewer,
    type Collection,
    type Viewer,
  } from './gallery.ts';

  let viewer = $state.raw<Viewer>();
  let collection = $state.raw<Collection>();
  let username = $state('');
  let password = $state('');
  let message = $state<N5Message>();
  let busy = $state(true);
  let saver = $state(false);
  const ownerActive = () => document.cookie.split('; ').some((value) => value.startsWith('immich_is_authenticated='));
  let ordinary = $state(ownerActive());
  let controller: AbortController | undefined;
  let lastFetch = 0;
  let lease: ReturnType<typeof setTimeout>;
  let channel: BroadcastChannel | undefined;

  function clear(reason?: N5Message) {
    controller?.abort();
    controller = undefined;
    clearTimeout(lease);
    collection = undefined;
    viewer = undefined;
    password = '';
    username = '';
    lastFetch = 0;
    message = reason;
    busy = false;
    saver = false;
  }

  function blocked() {
    const active = ownerActive();
    if (ordinary !== active) {
      clear();
      ordinary = active;
    }
    return active;
  }

  async function refresh(action: 'restore' | 'login' | 'poll' | 'saver') {
    if (blocked() || (controller && action === 'poll')) return;
    controller?.abort();
    const task = new AbortController();
    controller = task;
    const timeout = setTimeout(() => task.abort(), 20_000);
    const started = Date.now();
    busy = !viewer;
    message = undefined;
    try {
      const next = await authenticateViewer(
        task.signal,
        action === 'login' ? { login: username.trim(), password } : undefined,
      );
      if (blocked() || controller !== task) return;
      password = '';
      username = '';
      if (action === 'login') channel?.postMessage('changed');
      if (viewer && viewer.id !== next.id) {
        clear('n5_gallery_expired');
        return;
      }
      if (viewer && viewer.revision !== next.revision) {
        busy = true;
        collection = undefined;
        saver = false;
      }
      const useSaver = next.flags.useScreensaver && (saver || action === 'saver');
      if (!collection || action !== 'poll' || started - lastFetch >= 12_000) {
        const updated = await listViewer(next, task.signal, useSaver, collection);
        if (blocked() || controller !== task) return;
        collection = updated;
        lastFetch = started;
      }
      if (document.hidden) {
        clear();
        return;
      }
      viewer = next;
      if (action === 'saver') saver = useSaver;
      clearTimeout(lease);
      lease = setTimeout(() => clear('n5_gallery_connection'), Math.max(0, lastFetch + 30_000 - Date.now()));
    } catch (error) {
      if (blocked() || controller !== task) return;
      if (error instanceof AccessChanged) {
        clear(action === 'restore' ? undefined : action === 'login' ? 'n5_gallery_failed' : 'n5_gallery_expired');
      } else clear(action === 'login' ? 'n5_gallery_failed' : 'n5_gallery_connection');
    } finally {
      clearTimeout(timeout);
      if (controller === task) {
        busy = false;
        controller = undefined;
      }
    }
  }
  async function signOut() {
    clear();
    channel?.postMessage('changed');
    busy = true;
    const task = new AbortController();
    controller = task;
    const timeout = setTimeout(() => task.abort(), 10_000);
    try {
      await logoutViewer(task.signal);
    } catch {
      if (controller === task) message = 'n5_gallery_logout_error';
    } finally {
      clearTimeout(timeout);
      if (controller === task) {
        controller = undefined;
        busy = false;
      }
    }
  }

  onMount(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('amber-viewer');
      channel.addEventListener('message', () => clear('n5_gallery_expired'));
    }
    void refresh('restore');
    const watch = setInterval(blocked, 2000);
    const tick = setInterval(() => {
      if (!document.hidden && viewer) void refresh('poll');
    }, 10_000);
    const hide = () => {
      if (viewer) clear();
    };
    const resume = () => {
      if (!blocked() && !viewer && !controller && !message) void refresh('restore');
    };
    const visibility = () => (document.hidden ? hide() : resume());
    const offline = () => clear('n5_gallery_connection');
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', resume);
    window.addEventListener('focus', blocked);
    addEventListener('offline', offline);
    return () => {
      clearInterval(watch);
      clearInterval(tick);
      clear();
      channel?.close();
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('focus', blocked);
      removeEventListener('offline', offline);
    };
  });
</script>

<svelte:head><title>Amber · {$n5t('n5_gallery_login')}</title></svelte:head>
<div class="viewer-root">
  {#if ordinary}
    <main>
      <aside>
        <div class="mark"><img width="48" height="48" src="/icon.svg" alt="" />Amber</div>
        <h1>{$n5t('n5_gallery_login')}</h1>
        <p role="alert">{$n5t('n5_gallery_owner')}</p>
        <a data-sveltekit-reload href={Route.logout({ continue: Route.viewerGallery() })}>{$t('sign_out')}</a>
      </aside>
    </main>
  {:else if viewer && collection}
    {#key collection}
      <Gallery
        {viewer}
        {collection}
        {saver}
        onSaver={() => void refresh('saver')}
        onExit={() => (saver = false)}
        onLogout={() => void signOut()}
        onDenied={() => clear('n5_gallery_expired')}
      />
    {/key}
  {:else}
    <main>
      <form
        onsubmit={(event) => {
          event.preventDefault();
          void refresh('login');
        }}
      >
        <div class="mark"><img width="48" height="48" src="/icon.svg" alt="" />Amber</div>
        <h1>{$n5t('n5_gallery_login')}</h1>
        {#if message}<p role="alert">{$n5t(message)}</p>{/if}
        {#if message === 'n5_gallery_logout_error'}
          <button type="button" disabled={busy} onclick={() => void signOut()}>{$t('sign_out')}</button>
        {:else if message === 'n5_gallery_connection'}
          <button type="button" disabled={busy} onclick={() => void refresh('restore')}>
            {$n5t('n5_gallery_recheck')}
          </button>
          <button type="button" disabled={busy} onclick={() => void signOut()}>{$t('sign_out')}</button>
        {:else}
          <label>
            {$n5t('n5_gallery_user')}<input
              required
              autocomplete="username"
              autocapitalize="none"
              spellcheck="false"
              name="login"
              bind:value={username}
            />
          </label>
          <label>
            {$t('password')}<input
              required
              type="password"
              autocomplete="current-password"
              name="password"
              bind:value={password}
            />
          </label>
          <button type="submit" disabled={busy}>{busy ? $n5t('n5_desk_loading') : $t('to_login')}</button>
        {/if}
        <a data-sveltekit-reload href={Route.login()}>{$n5t('n5_gallery_regular')}</a>
      </form>
    </main>
  {/if}
</div>

<style>
  .viewer-root {
    --paper: #f8f7f3;
    --surface: #fff;
    --fg: #24231e;
    --muted: #74716a;
    --line: #e6e3da;
    --tint: #f7ecd8;
    --accent: #804c11;
    display: flex;
    flex-direction: column;
    background: var(--paper);
    color: var(--fg);
    height: 100dvh;
    overflow: hidden;
    font-size: 14px;
  }
  @media (prefers-color-scheme: dark) {
    .viewer-root {
      --paper: #161719;
      --surface: #202123;
      --fg: #f8f6f1;
      --muted: #b4b2ad;
      --line: #383838;
      --tint: #413320;
      --accent: #ffc575;
      color-scheme: dark;
    }
  }
  main {
    flex: 1;
    display: grid;
    overflow: auto;
    padding: 24px;
  }
  aside,
  form {
    width: min(100%, 372px);
    margin: auto;
    background: var(--surface);
    padding: 34px 30px;
    border: 1px solid var(--line);
    border-radius: 24px;
    box-shadow: 0 15px 40px #1b160709;
  }
  .mark {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    font-size: 32px;
    letter-spacing: -1.4px;
    font-weight: 700;
  }
  h1 {
    font-size: 16px;
    font-weight: 600;
    text-align: center;
    margin: 14px 0 22px;
  }
  label,
  input,
  button,
  a {
    display: block;
    width: 100%;
  }
  label {
    margin-top: 14px;
    font-weight: 500;
  }
  input,
  button {
    padding: 11px;
    border-radius: 10px;
  }
  input {
    border: 1px solid var(--line);
    margin-top: 5px;
    font-size: 16px;
    background: var(--paper);
  }
  button {
    background: #e9aa4e;
    color: #2b1c09;
    font-weight: 600;
    margin-top: 22px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.55;
  }
  a {
    margin-top: 20px;
    text-align: center;
    color: var(--accent);
  }
  p {
    color: var(--accent);
    background: var(--tint);
    padding: 12px;
    border-radius: 10px;
  }
</style>
