<script lang="ts">
  import { getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { Button, Icon } from '@immich/ui';
  import { mdiAlertCircleOutline, mdiCheckCircle, mdiSd } from '@mdi/js';
  import { onMount } from 'svelte';
  import { locale } from 'svelte-i18n';
  import { n5t } from '../i18n.ts';
  import { uploads } from '../upload/upload-queue.svelte.ts';
  import CardTile from './CardTile.svelte';
  import { askPermission, isPresent, permissionOf, rememberedCardFolder, type CardFolder } from './card-handle.ts';
  import { canViewFolder, droppedFiles, viewFolder } from './card-source.ts';
  import {
    cardFolder,
    done,
    isImported,
    loadPreview,
    pickNew,
    previews,
    readCard,
    readCardFolder,
    selected,
    session,
    startImport,
    toggle,
    toggleDay,
    uploadOf,
    type Entry,
    type View,
  } from './import-session.svelte.ts';

  // n5: importing a memory card into the photo library, like the iPhone's Photos import: everything on the card as
  // pictures by day, what was imported before marked (and not picked), the new ones picked; import what is picked.
  // The card's state lives outside this page (import-session), so leaving and coming back keeps it. A card picked
  // once is read again by itself: when this page opens, and when the card is put back in.
  const CARD_POLL_MS = 3000;

  let input = $state<HTMLInputElement>();
  let dragging = $state(false);
  // the card picked last, when the browser still has to be asked (one click) to read it again
  let remembered = $state<CardFolder | undefined>();
  let waiting = $state(false);

  const size = (bytes: number) => {
    const [value, unit] = getBytesWithUnit(bytes);
    return `${value} ${unit}`;
  };

  const entries = $derived(session.entries);
  const fresh = $derived(entries.filter((entry) => !isImported(entry)));
  const importedCount = $derived(entries.length - fresh.length);
  const picked = $derived(entries.filter(({ key }) => selected.has(key)));
  const pickedBytes = $derived(picked.reduce((sum, { file }) => sum + file.size, 0));
  const running = $derived(uploads.items.some(({ status }) => status === 'waiting' || status === 'uploading'));
  const runningCount = $derived(
    entries.filter((entry) => {
      const status = uploadOf(entry)?.status;
      return status === 'waiting' || status === 'uploading';
    }).length,
  );

  const shown = $derived(
    entries.filter(
      (entry) => session.view === 'all' || (session.view === 'imported' ? isImported(entry) : !isImported(entry)),
    ),
  );
  const dayName = (day: string) =>
    new Date(`${day}T12:00:00`).toLocaleDateString($locale ?? undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'short',
    });
  const byName = (a: Entry, b: Entry) => a.file.name.localeCompare(b.file.name);
  const days = $derived(
    [...new Set(shown.map(({ day }) => day))]
      .sort((a, b) => b.localeCompare(a))
      .map((day) => ({ day, items: shown.filter((entry) => entry.day === day).sort(byName) })),
  );

  const failed = (error: unknown) => handleError(error, $n5t('n5_import_check_failed'));

  const choose = (files: File[], from?: { name: string; folder?: CardFolder }) => {
    if (files.length > 0) {
      void readCard(files, from).catch(failed);
    }
  };

  const pickCard = async () => {
    if (!canViewFolder()) {
      input?.click();
      return;
    }
    try {
      const picked = await viewFolder();
      if (picked) {
        remembered = undefined;
        choose(picked.files, { name: picked.directory.name, folder: picked.directory as unknown as CardFolder });
      }
    } catch (error) {
      failed(error);
    }
  };

  const readAgain = async () => {
    if (remembered && (await askPermission(remembered)) === 'granted') {
      const folder = remembered;
      remembered = undefined;
      if (await isPresent(folder)) {
        void readCardFolder(folder).catch(failed);
      } else {
        waiting = true;
      }
    }
  };

  const onPicked = () => {
    const files = [...(input?.files ?? [])];
    // the same folder can be chosen again
    if (input) {
      input.value = '';
    }
    choose(files, { name: files[0]?.webkitRelativePath.split('/', 1)[0] ?? '' });
  };

  // the card picked last: read it when it is in; watch for it to come (or go) while this page is open
  onMount(() => {
    let stopped = false;
    let folder: CardFolder | undefined;
    const inactive = () => stopped || session.phase === 'checking' || running;
    const watch = async () => {
      if (inactive()) {
        return;
      }
      folder = cardFolder() ?? folder;
      if (!folder || (await permissionOf(folder)) !== 'granted') {
        return;
      }
      if (inactive()) return;
      const present = await isPresent(folder);
      if (inactive()) return;
      if (session.phase === 'review' && cardFolder()) {
        // taken out: the list stays, marked; put back in (or another card in its place): read again
        if (!present) {
          session.gone = true;
        } else if (session.gone) {
          void readCardFolder(folder).catch(failed);
        }
        return;
      }
      waiting = session.phase === 'pick' && !present;
      if (session.phase === 'pick' && present) {
        void readCardFolder(folder).catch(failed);
      }
    };
    void (async () => {
      if (session.phase === 'pick' && canViewFolder()) {
        const last = await rememberedCardFolder();
        if (last && !stopped) {
          folder = last;
          if ((await permissionOf(last)) === 'granted') {
            await watch();
          } else {
            remembered = last;
          }
        }
      }
    })();
    const timer = setInterval(() => void watch(), CARD_POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  });

  // a card or folder dragged onto the page (also keeps upstream's drop-to-upload away from here)
  const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
  const onDragOver = (event: DragEvent) => {
    if (hasFiles(event)) {
      event.preventDefault();
      event.stopPropagation();
      dragging = true;
    }
  };
  const onDrop = (event: DragEvent) => {
    if (!hasFiles(event) || !event.dataTransfer) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    dragging = false;
    if (running) {
      return;
    }
    void droppedFiles(event.dataTransfer)
      .then((files) => choose(files))
      .catch(failed);
  };

  const VIEWS: View[] = ['all', 'new', 'imported'];
</script>

<section
  class={[
    'mx-auto flex max-w-6xl flex-col gap-4 px-2 py-4 md:px-4',
    dragging && 'rounded-xl outline-2 outline-primary outline-dashed',
  ]}
  ondragover={onDragOver}
  ondragleave={() => (dragging = false)}
  ondrop={onDrop}
  aria-label={$n5t('n5_import_card')}
  data-n5-import
>
  <!-- webkitdirectory: the fallback; the browser asks for a folder and hands over every file in it, also over http -->
  <input bind:this={input} type="file" webkitdirectory multiple hidden onchange={onPicked} />

  {#if session.phase !== 'review'}
    <div
      class="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-gray-300 px-4 py-14 text-center dark:border-gray-700"
    >
      <Icon icon={mdiSd} size="2.5em" class="text-gray-400" aria-hidden />
      {#if remembered}
        <!-- the page's one primary action: white, not the theme color -->
        <Button leadingIcon={mdiSd} onclick={readAgain} class="bg-n5-fg! text-n5-bg! hover:opacity-90">
          {$n5t('n5_import_read_again', { name: remembered.name })}
        </Button>
        <Button variant="ghost" color="secondary" size="small" onclick={pickCard}>
          {$n5t('n5_import_choose_other')}
        </Button>
      {:else}
        <Button
          leadingIcon={mdiSd}
          disabled={session.phase === 'checking'}
          onclick={pickCard}
          class="bg-n5-fg! text-n5-bg! hover:opacity-90"
        >
          {$n5t('n5_import_choose')}
        </Button>
      {/if}
      {#if session.phase === 'checking'}
        <p class="text-sm text-gray-500">{$n5t('n5_import_checking', { count: session.checking })}</p>
      {:else if waiting}
        <p class="text-sm text-gray-500" data-n5-import-waiting>{$n5t('n5_import_waiting_card')}</p>
      {/if}
    </div>
  {:else}
    <!-- stays at the top while the pictures scroll -->
    <div
      class="sticky top-0 z-10 -mx-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-gray-200 bg-light/95 px-2 py-3 backdrop-blur-sm md:-mx-4 md:px-4 dark:border-gray-800"
      data-n5-import-toolbar
    >
      <div class="min-w-0 flex-1 text-sm">
        <p class="font-medium" data-n5-import-counts>
          {$n5t('n5_import_counts', { total: entries.length, fresh: fresh.length, imported: importedCount })}
        </p>
        <p class="text-xs text-gray-500 dark:text-gray-400" data-n5-import-skipped>
          {#if running}
            {$n5t('n5_import_running', { done: done.size, total: done.size + runningCount })}
          {:else if fresh.length === 0}
            <span class="inline-flex items-center gap-1 text-green-700 dark:text-green-400">
              <Icon icon={mdiCheckCircle} size="1.1em" aria-hidden />{$n5t('n5_import_all_in')}
            </span>
          {:else}
            {[
              session.skipped.proxies > 0 ? $n5t('n5_import_proxies', { count: session.skipped.proxies }) : '',
              session.skipped.other > 0 ? $n5t('n5_import_other', { count: session.skipped.other }) : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          {/if}
        </p>
      </div>

      <div class="flex rounded-full bg-subtle p-0.5 text-sm" role="tablist">
        {#each VIEWS as option (option)}
          <button
            type="button"
            role="tab"
            aria-selected={session.view === option}
            class={['rounded-full px-3 py-1', session.view === option ? 'bg-primary text-light' : 'hover:text-primary']}
            onclick={() => (session.view = option)}
          >
            {$n5t(`n5_import_view_${option}`)}
          </button>
        {/each}
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <Button size="small" variant="ghost" color="secondary" onclick={pickNew} disabled={fresh.length === 0}>
          {$n5t('n5_import_pick_new')}
        </Button>
        <Button
          size="small"
          variant="ghost"
          color="secondary"
          onclick={() => selected.clear()}
          disabled={picked.length === 0}
        >
          {$n5t('n5_import_pick_none')}
        </Button>
        <Button
          size="small"
          variant="ghost"
          color="secondary"
          leadingIcon={mdiSd}
          onclick={pickCard}
          disabled={running}
        >
          {$n5t('n5_import_choose_again')}
        </Button>
        <Button size="small" onclick={startImport} disabled={picked.length === 0} data-n5-import-start>
          {$n5t('n5_import_start', { count: picked.length, size: size(pickedBytes) })}
        </Button>
      </div>
    </div>

    {#if session.gone}
      <p
        class="flex items-center gap-2 rounded-xl bg-amber-500/15 p-3 text-sm text-amber-800 dark:text-amber-300"
        data-n5-import-gone
      >
        <Icon icon={mdiAlertCircleOutline} size="1.2em" aria-hidden />{$n5t('n5_import_card_gone')}
      </p>
    {/if}

    {#if entries.length === 0}
      <p class="rounded-xl bg-subtle p-4 text-sm">{$n5t('n5_import_nothing')}</p>
    {:else if shown.length === 0}
      <p class="rounded-xl bg-subtle p-4 text-sm">
        {$n5t(session.view === 'new' ? 'n5_import_nothing_new' : 'n5_import_none_imported')}
      </p>
    {/if}

    {#each days as group (group.day)}
      {const candidates = $derived(group.items.filter((entry) => !isImported(entry)))}
      {const allPicked = $derived(candidates.length > 0 && candidates.every(({ key }) => selected.has(key)))}
      <div data-n5-import-day={group.day}>
        <div class="mb-2 flex items-baseline gap-3">
          <h2 class="font-medium">{dayName(group.day)}</h2>
          <span class="text-xs text-gray-500">
            {$n5t('n5_import_day_counts', { fresh: candidates.length, total: group.items.length })}
          </span>
          {#if candidates.length > 0}
            <button
              type="button"
              class="ms-auto text-xs text-primary hover:underline"
              onclick={() => toggleDay(group.items)}
            >
              {allPicked ? $n5t('n5_import_unpick_day') : $n5t('n5_import_pick_day')}
            </button>
          {/if}
        </div>
        <div
          class="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-1.5 sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]"
        >
          {#each group.items as entry (entry.key)}
            <CardTile
              file={entry.file}
              kind={entry.kind}
              imported={isImported(entry)}
              selected={selected.has(entry.key)}
              preview={previews.get(entry.key)}
              upload={uploadOf(entry)}
              onToggle={() => toggle(entry)}
              onVisible={() => loadPreview(entry)}
            />
          {/each}
        </div>
      </div>
    {/each}
  {/if}
</section>
