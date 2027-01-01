<script lang="ts">
  import { n5t, type N5Message } from '#lib/n5/i18n.ts';
  import { daylightIcons, type DaylightIconName } from '#lib/n5/theme/daylight-icons.ts';
  import ScopeRules from '#lib/n5/viewer-admin/ScopeRules.svelte';
  import {
    flip,
    fresh,
    permissionKeys,
    presets,
    toggleFlag,
    validFilter,
    validLogin,
    validPassword,
    type Album,
    type Draft,
    type Facets,
    type Filter,
    type Flag,
    type Item,
    type Mode,
    type Preview,
    type Profile,
  } from '#lib/n5/viewer-admin/policy.ts';
  import { ViewerError, viewerAdmin } from '#lib/queries/viewer-admin.query.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { AssetMediaSize } from '@immich/sdk';
  import { untrack } from 'svelte';

  let {
    account,
    albums,
    facets,
    saved,
    dirty = $bindable(),
    saving = $bindable(),
    onSave,
    onReload,
  }: {
    account?: Profile;
    albums: Album[];
    facets?: Facets;
    saved: boolean;
    dirty: boolean;
    saving: boolean;
    onSave: (profile: Profile) => void;
    onReload: () => void;
  } = $props();

  const flags: Record<Flag, N5Message> = {
    downloadOriginal: 'n5_va_original',
    downloadArchive: 'n5_va_archive',
    showCity: 'n5_va_city',
    useScreensaver: 'n5_va_saver',
  };
  const templates = ['empty', 'family', 'tv'] as const;
  const tabLabels = {
    visible: 'n5_va_preview',
    pending: 'n5_va_pending',
    library: 'n5_va_library',
    excluded: 'n5_va_excluded',
    blocked: 'n5_va_blocked_items',
  } as const;

  const permissionNames = { empty: 'n5_va_empty', family: 'n5_va_family', tv: 'n5_va_tv' } as const;
  const pageSize = 24;
  const initial = untrack(() => $state.snapshot({ ...fresh(), ...account }));
  let draft = $state<Draft>(structuredClone(initial));
  const deny = $derived(draft.filter.mode === 'deny');
  const tabs = $derived<Mode[]>(['visible', deny ? 'blocked' : 'library', 'excluded', 'pending']);
  const scopeOk = $derived(validFilter(draft.filter) && (!deny || draft.include.length === 0));
  let approve = $state(false);
  let confirmed = $state<string>();
  const reviewNeeded = $derived(
    deny &&
      draft.enabled &&
      (!account?.enabled ||
        approve ||
        draft.auto !== initial.auto ||
        JSON.stringify(draft.filter) !== JSON.stringify(initial.filter) ||
        JSON.stringify(draft.albums) !== JSON.stringify(initial.albums) ||
        JSON.stringify(draft.exclude) !== JSON.stringify(initial.exclude)),
  );
  let password = $state('');
  let albumSearch = $state('');
  let limitWarning = $state(false);
  let selectedOnly = $state(false);
  let albumFilter = $state('');
  let mode = $state<Mode>('visible');
  let offset = $state(0);
  let preview = $state.raw<Preview>();
  let error = $state<N5Message>();
  let retry = $state(0);
  let active = $state.raw<Item>();
  let dialog: HTMLDialogElement;
  const name = $derived(draft.name.trim());
  const login = $derived(draft.login.trim().toLowerCase());
  const passwordOk = $derived(password === '' ? Boolean(account) : validPassword(password));
  const profileOk = $derived(Boolean(name) && validLogin(login) && passwordOk && scopeOk);
  const verified = $derived(!reviewNeeded || (preview && confirmed === preview.digest));
  const policy = $derived<Draft>({ ...draft, name: name || 'Viewer', login: validLogin(login) ? login : 'viewer' });
  const shown = $derived(
    albums.filter(
      (a) =>
        (!selectedOnly || draft.albums.includes(a.id)) &&
        a.name.toLowerCase().includes(albumSearch.trim().toLowerCase()),
    ),
  );
  const thumb = (id: string) => getAssetMediaUrl({ id, size: AssetMediaSize.Thumbnail });
  const changed = $derived(Boolean(password) || approve || JSON.stringify(draft) !== JSON.stringify(initial));

  $effect(() => {
    dirty = changed;
  });

  $effect(() => {
    const query = $state.snapshot({ policy, approve, mode, offset, albumFilter, retry });
    const controller = new AbortController();
    preview = undefined;
    error = undefined;
    if (!scopeOk) return;
    const timer = setTimeout(() => {
      void viewerAdmin
        .preview(
          query.policy,
          {
            mode: query.mode,
            offset: query.offset,
            approve: query.approve,
            limit: pageSize,
            albumId: query.mode === 'library' && query.albumFilter ? query.albumFilter : undefined,
          },
          controller.signal,
        )
        .then((result) => {
          if (controller.signal.aborted) return;
          if (result.total <= query.offset && query.offset > 0) offset = 0;
          else preview = result;
        })
        .catch((error_: unknown) => {
          if (!controller.signal.aborted)
            error = error_ instanceof ViewerError && error_.status === 409 ? 'n5_va_stale' : 'n5_va_fail';
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });

  function changeFilter(next: Filter, preset = false) {
    if (next.mode !== draft.filter.mode) {
      if (
        (draft.albums.length > 0 || draft.include.length > 0 || draft.filter.rules.length > 0) &&
        !confirm($n5t('n5_va_mode_reset'))
      )
        return;
      draft.include = [];
      draft.albums = [];
      draft.auto = false;
      selectedOnly = false;
      albumSearch = '';
    } else if (preset && draft.filter.rules.length > 0 && !confirm($n5t('n5_va_replace_rules'))) {
      return;
    }
    draft.filter = next;
    approve = false;
    confirmed = undefined;
    switchTab('visible');
  }

  function switchTab(tab: Mode) {
    offset = 0;
    mode = tab;
  }

  function toggle(field: 'albums' | 'include' | 'exclude', id: string) {
    if (deny && field === 'include') return;
    const next = flip(draft[field], id);
    limitWarning = next.length > (field === 'albums' ? 500 : 2000);
    if (!limitWarning) {
      draft[field] = next;
      if (field === 'albums') {
        approve = false;
        switchTab('visible');
      }
    }
  }

  function toggleApproval() {
    approve = !approve;
    switchTab('visible');
  }

  function open(item: Item) {
    active = item;
    dialog.showModal();
  }

  function changeItem(field: 'include' | 'exclude', id: string) {
    toggle(field, id);
    dialog.close();
  }

  async function save() {
    if (!preview || !profileOk || !verified || mode !== 'visible' || saving) return;
    saving = true;
    error = undefined;
    try {
      const result = await viewerAdmin.save(policy, {
        approve,
        digest: preview.digest,
        password: password || undefined,
      });
      onSave(result);
    } catch (error_) {
      error =
        error_ instanceof ViewerError && error_.status === 409
          ? error_.message === 'Login already in use'
            ? 'n5_va_duplicate'
            : 'n5_va_stale'
          : 'n5_va_save_error';
    } finally {
      saving = false;
    }
  }
</script>

{#snippet icon(key: DaylightIconName)}
  <svg aria-hidden="true" viewBox="0 0 24 24"><path d={daylightIcons[key]} /></svg>
{/snippet}
{#snippet inputSwitch(value: boolean)}
  <span class="knob" class:checked={value}></span>
{/snippet}

<fieldset disabled={saving}>
  <div class="identity">
    <label>
      {$n5t('n5_va_display')}
      <input bind:value={draft.name} maxlength="64" autocomplete="off" placeholder={$n5t('n5_va_family')} />
    </label>
    <label>
      {$n5t('n5_va_login')}
      <input
        bind:value={draft.login}
        maxlength="80"
        aria-invalid={!!login && !validLogin(login)}
        autocomplete="off"
        autocapitalize="none"
        spellcheck="false"
        placeholder={$n5t('n5_va_login_hint')}
      />
    </label>
    <label>
      {$n5t(account ? 'n5_va_reset' : 'n5_va_password')}
      <input
        type="password"
        bind:value={password}
        autocomplete="new-password"
        aria-invalid={!!password && !passwordOk}
        placeholder={$n5t(account ? 'n5_va_keep' : 'n5_va_size')}
      />
    </label>
    <button
      type="button"
      class="switch"
      role="switch"
      aria-checked={draft.enabled}
      onclick={() => (draft.enabled = !draft.enabled)}
    >
      {$n5t('n5_va_enabled')}{@render inputSwitch(draft.enabled)}
    </button>
  </div>
  {#if !draft.enabled}<p class="notice">{$n5t('n5_va_inactive_hint')}</p>{/if}
  {#if login && !validLogin(login)}<p class="notice">{$n5t('n5_va_login_hint')}</p>{/if}
  {#if password && !passwordOk}<p class="notice">{$n5t('n5_va_password')} · {$n5t('n5_va_size')}</p>{/if}
  <div class="split">
    <section class="sources">
      <ScopeRules filter={draft.filter} {facets} onChange={changeFilter} />
      <div class="group-title albums-title">
        <h2>{$n5t(deny ? 'n5_va_blocked_albums' : 'n5_va_albums')} · {draft.albums.length}</h2>
        <button type="button" class="text-action" onclick={() => (selectedOnly = !selectedOnly)}>
          {$n5t(selectedOnly ? 'n5_range_show_all' : 'n5_range_selected_only')}
        </button>
      </div>
      <input
        type="search"
        aria-label={$n5t('n5_albums_search')}
        placeholder={$n5t('n5_albums_search')}
        bind:value={albumSearch}
      />
      <div class="album-list">
        {#each shown as album (album.id)}
          <button
            type="button"
            class="album"
            aria-pressed={draft.albums.includes(album.id)}
            onclick={() => toggle('albums', album.id)}
          >
            {#if album.coverId}<img src={thumb(album.coverId)} loading="lazy" alt="" />{:else}<span class="placeholder">
                {@render icon('images')}
              </span>{/if}
            <span class="album-info">
              <strong>{album.name}</strong><small>{$n5t('n5_items', { count: album.count })}</small>
            </span>
            <span class="tick">
              {#if draft.albums.includes(album.id)}{@render icon('check')}{/if}
            </span>
          </button>
        {:else}<p>{$n5t('n5_va_no_albums')}</p>{/each}
      </div>
      <h2>{$n5t('n5_va_new_items')}</h2>
      <div class="segmented">
        <button
          type="button"
          aria-pressed={!draft.auto}
          onclick={() => {
            draft.auto = false;
            approve = false;
            switchTab('visible');
          }}
        >
          {$n5t('n5_va_review')}
        </button>
        <button
          type="button"
          aria-pressed={draft.auto}
          onclick={() => {
            draft.auto = true;
            approve = false;
            switchTab('visible');
          }}
        >
          {$n5t('n5_va_auto')}
        </button>
      </div>
      <p>{$n5t(draft.auto ? 'n5_va_auto_help' : 'n5_va_review_help')}</p>
    </section>
    <section class="access">
      <div class="group-title">
        <h2>{$n5t('n5_va_settings')}</h2>
        <div class="templates">
          <small>{$n5t('n5_va_template')}</small>
          {#each templates as template (template)}
            <button type="button" onclick={() => (draft.flags = { ...presets[template] })}>
              {$n5t(permissionNames[template])}
            </button>
          {/each}
        </div>
      </div>
      <div class="flags">
        {#each permissionKeys as key (key)}
          <button
            type="button"
            class="switch"
            role="switch"
            aria-checked={draft.flags[key]}
            disabled={key === 'downloadArchive' && !draft.flags.downloadOriginal}
            onclick={() => (draft.flags = toggleFlag(draft.flags, key))}
          >
            {$n5t(flags[key])}{@render inputSwitch(draft.flags[key])}
          </button>
        {/each}
      </div>
      <p class="tip" class:risk={draft.flags.downloadOriginal}>
        {@render icon('info')}{$n5t(draft.flags.downloadOriginal ? 'n5_va_warn' : 'n5_va_preview_only')}
      </p>
      <div class="modes">
        {#each tabs as tab (tab)}
          {#if tab !== 'pending' || (!draft.auto && account && !approve)}
            <button type="button" aria-pressed={mode === tab} onclick={() => switchTab(tab)}>
              {$n5t(tabLabels[tab])}
              {#if tab === 'blocked' && preview}
                · {preview.blocked}
              {:else if tab === 'excluded'}
                · {draft.exclude.length}
              {:else if tab === 'library'}
                · {draft.include.length}
              {:else if tab === 'pending' && preview?.pending}
                · {preview.pending}{/if}
            </button>
          {/if}
        {/each}
      </div>
      {#if mode === 'library'}
        <select aria-label={$n5t('n5_nav_albums')} bind:value={albumFilter} onchange={() => (offset = 0)}>
          <option value="">{$n5t('n5_va_show_all')}</option>
          {#each albums as album (album.id)}<option value={album.id}>{album.name}</option>{/each}
        </select>
      {/if}
      {#if approve}
        <button type="button" class="text-action" onclick={toggleApproval}>{$n5t('n5_va_approved')}</button>
      {:else if mode === 'pending' && preview?.pending}
        <button type="button" class="text-action" onclick={toggleApproval}>
          {$n5t('n5_va_approve', { count: preview.pending })}
        </button>
      {/if}
      {#if preview}
        <div class="group-title">
          <strong aria-live="polite">
            {$n5t('n5_va_total', { photos: preview.total - preview.videos, videos: preview.videos })}
          </strong>
          {#if preview.total > pageSize}
            <div class="pages">
              <button
                type="button"
                disabled={!offset}
                aria-label={$n5t('n5_range_previous_page')}
                onclick={() => (offset -= pageSize)}
              >
                ←
              </button>
              <input
                type="number"
                aria-label={$n5t('n5_range_page')}
                min={1}
                max={Math.ceil(preview.total / pageSize)}
                value={offset / pageSize + 1}
                onchange={(event) => {
                  const input = event.currentTarget;
                  if (input.value && input.validity.valid) offset = (input.valueAsNumber - 1) * pageSize;
                  else input.value = String(offset / pageSize + 1);
                }}
              />
              <small>/ {Math.ceil(preview.total / pageSize)}</small>
              <button
                type="button"
                disabled={offset + pageSize >= preview.total}
                aria-label={$n5t('n5_range_next_page')}
                onclick={() => (offset += pageSize)}
              >
                →
              </button>
            </div>
          {/if}
        </div>
        {#if preview.items.length > 0}
          <p>
            {$n5t(
              mode === 'library'
                ? 'n5_va_library_hint'
                : mode === 'blocked'
                  ? 'n5_va_blocked_hint'
                  : mode === 'pending'
                    ? 'n5_va_pending_hint'
                    : mode === 'excluded'
                      ? 'n5_va_excluded_hint'
                      : 'n5_va_details',
            )}
          </p>
          <div class="gallery">
            {#each preview.items as item (item.id)}
              <button type="button" class="tile" aria-label={item.at} onclick={() => open(item)}>
                <img src={thumb(item.id)} alt="" loading="lazy" />
                {#if item.video}<span class="video">{@render icon('video')}</span>{/if}
                {#if draft.exclude.includes(item.id)}<span class="badge excluded">{@render icon('x')}</span>
                {:else if draft.include.includes(item.id)}<span class="badge">{@render icon('check')}</span>{/if}
              </button>
            {/each}
          </div>
        {:else}
          <div class="empty">
            {@render icon('images')}{$n5t(mode === 'visible' ? 'n5_va_no_items' : 'n5_range_no_matches')}
          </div>
        {/if}
      {:else if !scopeOk}
        <div class="empty">{$n5t(draft.filter.rules.length > 0 ? 'n5_va_rule_invalid' : 'n5_va_rule_missing')}</div>
      {:else if !error}
        <div class="empty">{$n5t('n5_desk_loading')}</div>
      {/if}
    </section>
  </div>
  <footer>
    {#if error}
      <div role="alert">
        {$n5t(error)}
        {#if error === 'n5_va_stale'}<button type="button" class="text-action" onclick={onReload}>
            {$n5t('n5_va_reload')}
          </button>
        {:else}<button type="button" class="text-action" onclick={() => retry++}>{$n5t('n5_va_retry')}</button>{/if}
      </div>
    {:else if limitWarning}<div role="alert">{$n5t('n5_va_limit')}</div>
    {:else if reviewNeeded && preview && mode === 'visible'}
      <label class="review">
        <input
          type="checkbox"
          checked={verified}
          onchange={(event) => (confirmed = event.currentTarget.checked ? preview?.digest : undefined)}
        />
        {$n5t('n5_va_confirm_deny', { count: preview.total })}
      </label>
    {:else if saved && !dirty}<strong aria-live="polite">{$n5t('n5_va_saved')}</strong>
    {:else}<p>{$n5t('n5_va_saved_scope')}</p>{/if}
    <div class="actions">
      {#if dirty}<button type="button" onclick={onReload}>{$n5t('n5_range_cancel')}</button>{/if}
      {#if mode === 'visible'}
        <button
          type="button"
          class="primary"
          disabled={!profileOk || !preview || !verified || !dirty || error === 'n5_va_stale'}
          onclick={() => void save()}
        >
          {$n5t(saving ? 'n5_desk_loading' : 'n5_va_confirm')}
        </button>
      {:else}
        <button type="button" class="primary" onclick={() => switchTab('visible')}>
          {$n5t('n5_settings_preview')}
        </button>
      {/if}
    </div>
  </footer>
</fieldset>

<dialog bind:this={dialog} aria-label={$n5t('n5_settings_preview')} onclose={() => (active = undefined)}>
  {#if active}
    <div class="group-title">
      <h2>{active.at.replace('T', ' ')}</h2>
      <button type="button" aria-label={$n5t('n5_range_close')} onclick={() => dialog.close()}>
        {@render icon('x')}
      </button>
    </div>
    <img class="large" src={getAssetMediaUrl({ id: active.id, size: AssetMediaSize.Preview })} alt={active.at} />
    {#if mode === 'visible'}
      <p>
        {$n5t('n5_va_sources')} · {[
          ...(deny
            ? [$n5t('n5_va_source_other')]
            : active.albums
                .filter((id) => draft.albums.includes(id))
                .map((id) => albums.find((a) => a.id === id)?.name)),
          ...(!deny && active.albums.length === 0 && !draft.include.includes(active.id)
            ? [$n5t('n5_va_source_rules')]
            : []),
          ...(draft.include.includes(active.id) ? [$n5t('n5_va_picked')] : []),
        ]
          .filter(Boolean)
          .join('、')}
      </p>
    {/if}
    <div class="actions">
      {#if !deny && (mode === 'library' || draft.include.includes(active.id))}
        <button type="button" class="primary" onclick={() => active && changeItem('include', active.id)}>
          {$n5t(draft.include.includes(active.id) ? 'n5_va_remove' : 'n5_va_add')}
        </button>
      {/if}
      <button type="button" class="negative" onclick={() => active && changeItem('exclude', active.id)}>
        {$n5t(draft.exclude.includes(active.id) ? 'n5_va_allow' : 'n5_va_blocked')}
      </button>
    </div>
  {/if}
</dialog>

<style>
  fieldset {
    margin: 0;
    border: 0;
    padding: 0;
    min-width: 0;
  }
  button,
  .actions,
  .group-title,
  .templates,
  .modes,
  .pages,
  footer,
  .tip {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  button,
  input,
  select {
    font: inherit;
    line-height: 1.4;
    border: 1px solid var(--line);
    border-radius: 9px;
    padding: 9px 11px;
    background: var(--panel);
    color: inherit;
  }
  input,
  select {
    width: 100%;
    font-weight: 400;
    min-width: 0;
  }
  input[aria-invalid='true'] {
    border-color: var(--danger);
  }
  input::placeholder {
    color: var(--muted);
  }
  button {
    justify-content: center;
    cursor: pointer;
    font-weight: 530;
    font-size: 13px;
  }
  button:hover:not(:disabled) {
    border-color: var(--selected);
    color: var(--gold);
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  button[aria-pressed='true'],
  button[aria-checked='true'] {
    border-color: var(--selected);
    color: var(--gold);
    background: var(--soft);
  }
  svg {
    flex: none;
    width: 17px;
    height: 17px;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.8;
  }
  h2 {
    font-size: 15px;
    font-weight: 640;
  }
  strong {
    font-weight: 580;
  }
  small,
  p {
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.55;
  }
  .identity {
    display: grid;
    grid-template-columns: 0.8fr 1fr 1fr auto;
    align-items: end;
    gap: 14px;
    padding: 18px 22px;
    border-bottom: 1px solid var(--line);
  }
  .identity label {
    display: grid;
    gap: 6px;
    font-size: 13px;
    font-weight: 580;
    min-width: 0;
  }
  .switch {
    justify-content: space-between;
    min-height: 38px;
  }
  .knob {
    display: block;
    flex-shrink: 0;
    width: 30px;
    height: 18px;
    background: var(--muted);
    border-radius: 15px;
    padding: 2px;
  }
  .knob::after {
    content: '';
    display: block;
    background: white;
    width: 14px;
    height: 14px;
    border-radius: 100%;
    box-shadow: 0 1px 2px #0002;
  }
  .knob.checked {
    background: var(--gold);
  }
  .knob.checked::after {
    margin-inline-start: auto;
    background: var(--panel);
  }
  .notice {
    padding: 10px 22px;
    color: var(--danger);
    background: var(--soft);
  }
  .split {
    display: grid;
    grid-template-columns: minmax(330px, 36%) minmax(0, 1fr);
  }
  section {
    padding: 20px 22px;
    min-width: 0;
  }
  .group-title,
  .templates,
  .modes,
  .actions,
  footer {
    flex-wrap: wrap;
  }
  .group-title {
    justify-content: space-between;
    margin-bottom: 10px;
  }
  .group-title strong {
    font-size: 13px;
  }
  .text-action {
    border: none;
    color: var(--gold);
    background: transparent;
    font-size: 13px;
    padding: 4px 0;
  }
  .text-action:hover {
    text-decoration: underline;
  }
  .sources {
    background: color-mix(in srgb, var(--field) 48%, var(--panel));
    border-inline-end: 1px solid var(--line);
  }
  .albums-title {
    margin-top: 16px;
    border-top: 1px solid var(--line);
    padding-top: 14px;
  }
  .review {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    color: var(--gold);
    cursor: pointer;
  }
  .review input {
    width: 17px;
    height: 17px;
    accent-color: var(--gold);
    flex: none;
  }
  .album-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 230px;
    overflow: auto;
    overscroll-behavior: contain;
    padding: 2px;
    margin: 8px -2px 18px;
    scrollbar-width: thin;
  }
  .album {
    width: 100%;
    gap: 10px;
    justify-content: flex-start;
    text-align: start;
    padding: 7px;
    min-height: 55px;
  }
  .album img,
  .placeholder {
    flex: none;
    width: 44px;
    height: 41px;
    border-radius: 6px;
    object-fit: cover;
  }
  .placeholder {
    display: grid;
    place-items: center;
    background: var(--field);
  }
  .album-info {
    display: grid;
    min-width: 0;
    flex: 1;
    gap: 3px;
  }
  .album-info strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tick {
    width: 18px;
    height: 18px;
    border: 1px solid var(--line);
    border-radius: 6px;
    flex: none;
  }
  .album[aria-pressed='true'] .tick {
    background: var(--gold);
    color: var(--panel);
    border-color: var(--gold);
  }
  .segmented {
    display: flex;
    gap: 3px;
    border-radius: 10px;
    background: var(--field);
    padding: 3px;
    margin: 10px 0;
  }
  .segmented button {
    background: none;
    border-color: transparent;
    flex: 1;
    padding: 7px;
  }
  .segmented button[aria-pressed='true'] {
    background: var(--panel);
    border-color: var(--line);
  }
  .templates {
    gap: 5px;
  }
  .templates small {
    margin-inline-end: 5px;
  }
  .templates button,
  .pages button {
    padding: 5px 9px;
    font-size: 12px;
    border-radius: 7px;
  }
  .flags {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 7px;
  }
  .tip {
    align-items: start;
    margin: 10px 0 17px;
  }
  .risk {
    color: var(--gold);
  }
  .modes {
    margin: 0 0 13px;
    gap: 4px;
    border-top: 1px solid var(--line);
    padding-top: 14px;
  }
  .modes button {
    border: 1px solid transparent;
    padding: 7px 10px;
  }
  .modes button[aria-pressed='true'] {
    background: var(--field);
    color: var(--ink);
    font-weight: 650;
  }
  select {
    margin: 0 0 12px;
    width: min(100%, 300px);
  }
  .pages input {
    width: 6em;
    padding: 5px 6px;
    font-size: 12px;
  }
  .gallery {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 5px;
    margin-top: 11px;
  }
  .tile {
    position: relative;
    padding: 0;
    border: none;
    aspect-ratio: 1.4;
    overflow: hidden;
    border-radius: 6px;
  }
  .tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .tile:hover {
    box-shadow: 0 0 0 2px var(--gold);
  }
  .badge,
  .video {
    position: absolute;
    bottom: 4px;
    right: 4px;
    background: #1415169c;
    color: white;
    padding: 3px;
    border-radius: 5px;
  }
  .badge {
    left: 4px;
    top: 4px;
    bottom: auto;
    right: auto;
    color: var(--panel);
    background: var(--gold);
  }
  .excluded {
    background: var(--danger);
  }
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    text-align: center;
    min-height: 160px;
    margin: 10px 0;
    color: var(--muted);
    background: var(--field);
    border-radius: 12px;
    padding: 12px;
    font-size: 13px;
  }
  .empty svg {
    width: 26px;
    height: 26px;
  }
  footer {
    padding: 15px 22px;
    justify-content: space-between;
    border-top: 1px solid var(--line);
  }
  footer strong {
    color: var(--gold);
  }
  footer div[role='alert'] {
    color: var(--danger);
  }
  .actions {
    margin-inline-start: auto;
    justify-content: end;
  }
  .actions button.primary {
    border-color: var(--ink);
    color: var(--panel);
    background: var(--ink);
    min-width: 92px;
  }
  .actions button.primary:hover:not(:disabled) {
    background: var(--gold);
  }
  .negative {
    color: var(--danger);
  }
  dialog {
    width: min(520px, 94vw);
    margin: auto;
    border-radius: 16px;
    padding: 18px;
    box-shadow: 0 8px 36px #0003;
    color: var(--ink);
    background: var(--panel);
  }
  dialog::backdrop {
    background: #14130ec2;
  }
  dialog .large {
    width: 100%;
    max-height: 50dvh;
    object-fit: contain;
    border-radius: 10px;
    background: var(--field);
  }
  dialog p {
    margin-top: 10px;
    overflow-wrap: anywhere;
  }
  dialog .actions {
    margin-top: 15px;
  }
  @media (max-width: 1270px) {
    .flags {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .gallery {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    section {
      padding: 16px;
    }
    .identity {
      grid-template-columns: 1fr 1fr;
      padding: 16px;
    }
  }
  @media (max-width: 820px) {
    .split {
      display: flex;
      flex-direction: column;
    }
    .sources {
      border-inline-end: none;
      border-bottom: 1px solid var(--line);
    }
    .album-list {
      max-height: 188px;
    }
    .identity {
      gap: 10px;
    }
    .gallery {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .tile {
      aspect-ratio: 1.1;
    }
    .templates small {
      display: none;
    }
    .switch {
      padding: 8px;
      font-size: 12px;
    }
    .modes button {
      padding: 5px 7px;
    }
    footer {
      padding: 12px 16px;
    }
  }
</style>
