<script lang="ts">
  import { n5t } from '#lib/n5/i18n.ts';
  import { daylightIcons } from '#lib/n5/theme/daylight-icons.ts';
  import PermissionEditor from '#lib/n5/viewer-admin/PermissionEditor.svelte';
  import type { Album, Facets, Profile } from '#lib/n5/viewer-admin/policy.ts';
  import { viewerAdmin } from '#lib/queries/viewer-admin.query.ts';
  import { Route } from '#lib/route.ts';
  import { onMount } from 'svelte';
  import { beforeNavigate } from '$app/navigation';

  let accounts = $state.raw<Profile[]>([]);
  let albums = $state.raw<Album[]>([]);
  let facets = $state.raw<Facets>();
  let selected = $state<string>();
  let loading = $state(true);
  let failed = $state(false);
  let saved = $state(false);
  let copied = $state(false);
  let dirty = $state(false);
  let saving = $state(false);
  let showLink = $state(false);
  let link = $state('');
  let signal: AbortSignal;
  const account = $derived(accounts.find((a) => a.id === selected));
  const canLeave = () => !saving && (!dirty || confirm($n5t('n5_va_discard')));

  async function load() {
    loading = true;
    failed = false;
    saved = false;
    try {
      const result = await viewerAdmin.list(signal);
      albums = result.albums;
      facets = result.facets;
      accounts = result.accounts;
      if (accounts.every((a) => a.id !== selected)) selected = accounts[0]?.id;
    } catch {
      failed = true;
    } finally {
      loading = false;
    }
  }

  function select(id?: string) {
    if (selected === id || !canLeave()) return;
    selected = id;
    saved = false;
    dirty = false;
  }

  function update(profile: Profile) {
    accounts = [profile, ...accounts.filter((a) => a.id !== profile.id)];
    selected = profile.id;
    saved = true;
    dirty = false;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
    } catch {
      showLink = true;
    }
  }

  onMount(() => {
    const controller = new AbortController();
    signal = controller.signal;
    link = new URL(Route.viewerGallery(), location.origin).href;
    void load();
    return () => controller.abort();
  });

  beforeNavigate(({ cancel }) => {
    if (!canLeave()) cancel();
  });
</script>

<div class="viewers">
  <div class="heading">
    <div>
      <h1>{$n5t('n5_va_title')}</h1>
      <p>{$n5t('n5_va_help')}</p>
    </div>
    {#if account}<button
        type="button"
        class="create-account"
        disabled={loading || failed || saving}
        onclick={() => select()}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={daylightIcons['user-round-plus']} /></svg>
        {$n5t('n5_va_create')}
      </button>{/if}
  </div>
  {#if failed}
    <div role="alert">
      {$n5t('n5_va_fail')} <button type="button" onclick={() => void load()}>{$n5t('n5_va_retry')}</button>
    </div>
  {:else if loading}
    <p aria-live="polite">{$n5t('n5_desk_loading')}</p>
  {:else}
    <div class="panel">
      <div class="account-tabs">
        {#each accounts as profile (profile.id)}
          <button
            type="button"
            aria-pressed={profile.id === selected}
            disabled={saving}
            onclick={() => select(profile.id)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={daylightIcons['circle-user-round']} /></svg>
            <span>{profile.name}</span>
            <small>{profile.enabled ? profile.login : $n5t('n5_va_paused')}</small>
          </button>
        {/each}
        {#if !account}
          <button type="button" aria-pressed="true">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={daylightIcons.plus} /></svg>{$n5t('n5_va_create')}
          </button>
        {/if}
      </div>
      {#key account}
        <PermissionEditor
          {albums}
          {facets}
          {account}
          {saved}
          bind:dirty
          bind:saving
          onSave={update}
          onReload={() => {
            if (canLeave()) {
              dirty = false;
              void load();
            }
          }}
        />
      {/key}
    </div>
  {/if}
  <div class="portal">
    <div class="section-actions">
      <a href={Route.viewerGallery()} target="_blank" rel="noopener noreferrer">{$n5t('n5_va_portal')} ↗</a>
      <button type="button" onclick={() => void copy()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={daylightIcons.copy} /></svg>
        {copied ? $n5t('n5_va_copied') : $n5t('n5_va_copy')}
      </button>
      {#if showLink}<input
          aria-label={$n5t('n5_va_portal')}
          readonly
          value={link}
          onclick={(e) => e.currentTarget.select()}
        />{/if}
    </div>
    <p>{$n5t('n5_va_link_help')}</p>
  </div>
</div>

<style>
  .viewers {
    --line: var(--sun-line, light-dark(#e8e6de, #343638));
    --muted: var(--sun-muted, light-dark(#716f68, #b5b6b6));
    --panel: var(--sun-panel, light-dark(#fffefa, #1c1e20));
    --soft: var(--sun-soft, light-dark(#fcf6eb, #372c21));
    --field: var(--sun-field, light-dark(#f3f2ed, #26282b));
    --gold: var(--sun-text, light-dark(#834e10, #ffc366));
    --selected: var(--sun-border, light-dark(#eacb90, #876531));
    --danger: var(--sun-danger, light-dark(#ae3328, #ff9990));
    --ink: var(--sun-ink, light-dark(#2b2b26, #f1efea));
    margin: 14px auto;
    width: min(1280px, 100%);
    color: var(--ink);
    font-size: 14px;
    line-height: 1.5;
  }
  .heading,
  .section-actions,
  .account-tabs,
  button,
  a {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .heading,
  .section-actions {
    flex-wrap: wrap;
  }
  .heading {
    justify-content: space-between;
    margin-bottom: 18px;
  }
  h1 {
    font-size: 22px;
    font-weight: 650;
  }
  p {
    font-size: 13px;
    color: var(--muted);
    margin: 5px 0;
  }
  .panel {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 16px;
    overflow: hidden;
  }
  .account-tabs {
    gap: 6px;
    padding: 12px 18px;
    overflow: auto;
    border-bottom: 1px solid var(--line);
  }
  button,
  a {
    border-radius: 9px;
    padding: 8px 12px;
    gap: 7px;
    font-weight: 560;
    white-space: nowrap;
    cursor: pointer;
  }
  button span {
    max-width: 170px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  small {
    font-weight: 400;
    opacity: 0.75;
  }
  button:hover:not(:disabled),
  a:hover {
    background: var(--field);
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .account-tabs button[aria-pressed='true'] {
    background: var(--soft);
    color: var(--gold);
    box-shadow: inset 0 0 0 1px var(--selected);
  }
  .create-account {
    background: var(--ink);
    color: var(--panel);
    padding: 10px 15px;
  }
  .create-account:hover:not(:disabled) {
    background: var(--gold);
  }
  .portal {
    margin: 14px 0;
    padding: 4px;
  }
  .portal p {
    padding: 0 8px;
  }
  .portal button,
  a {
    color: var(--gold);
    font-size: 13px;
    padding: 6px 8px;
  }
  input {
    background: var(--field);
    border: 1px solid var(--line);
    padding: 6px;
    min-width: 0;
    border-radius: 6px;
  }
  svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.75;
  }
  @media (max-width: 680px) {
    .account-tabs {
      padding: 10px;
    }
    .heading {
      margin-inline: 4px;
    }
    .create-account:disabled {
      display: none;
    }
  }
</style>
