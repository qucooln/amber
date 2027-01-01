<script lang="ts">
  import AuthPageLayout from '#lib/components/layouts/AuthPageLayout.svelte';
  import { n5t, type N5Message } from '#lib/n5/i18n.ts';
  import { Route } from '#lib/route.ts';
  import { Alert, Button, Field, Input, PasswordInput, Stack, TooltipProvider } from '@immich/ui';
  import { onMount } from 'svelte';
  import { t } from 'svelte-i18n';
  import LoginMethods from '../auth/login/LoginMethods.svelte';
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

<svelte:head><title>{viewer ? 'Amber' : $t('login') + ' - Amber'}</title></svelte:head>
{#if !ordinary && viewer && collection}
  <div class="viewer-root">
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
  </div>
{:else}
  <TooltipProvider>
    <AuthPageLayout title={$t('login')}>
      <Stack gap={4}>
        {#if ordinary}
          <Alert color="warning"><span role="alert">{$n5t('n5_gallery_owner')}</span></Alert>
          <a
            class="text-center font-medium hover:underline"
            data-sveltekit-reload
            href={Route.logout({ continue: Route.viewerGallery() })}
          >
            {$t('sign_out')}
          </a>
        {:else}
          <LoginMethods username />
          {#if message}<Alert color="danger"><span role="alert">{$n5t(message)}</span></Alert>{/if}
          {#if message === 'n5_gallery_logout_error'}
            <Button type="button" disabled={busy} onclick={() => void signOut()}>{$t('sign_out')}</Button>
          {:else if message === 'n5_gallery_connection'}
            <Button type="button" disabled={busy} onclick={() => void refresh('restore')}>
              {$n5t('n5_gallery_recheck')}
            </Button>
            <Button type="button" color="secondary" disabled={busy} onclick={() => void signOut()}>
              {$t('sign_out')}
            </Button>
          {:else}
            <form
              class="flex flex-col gap-4"
              onsubmit={(event) => {
                event.preventDefault();
                if (!busy) void refresh('login');
              }}
            >
              <Field label={$n5t('n5_gallery_user')} required="indicator">
                <Input
                  id="login"
                  required
                  autocomplete="username"
                  autocapitalize="none"
                  spellcheck="false"
                  name="login"
                  disabled={busy}
                  bind:value={username}
                />
              </Field>
              <Field label={$t('password')} required="indicator">
                <PasswordInput
                  id="password"
                  name="password"
                  required
                  disabled={busy}
                  bind:value={password}
                  autocomplete="current-password"
                />
              </Field>
              <Button type="submit" size="large" shape="round" fullWidth disabled={busy} loading={busy} class="mt-6">
                {$t('to_login')}
              </Button>
            </form>
          {/if}
        {/if}
      </Stack>
    </AuthPageLayout>
  </TooltipProvider>
{/if}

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
</style>
