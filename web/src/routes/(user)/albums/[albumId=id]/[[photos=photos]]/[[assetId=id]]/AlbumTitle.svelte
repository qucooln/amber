<script lang="ts">
  import { folderOf, joinAlbumName, leafOf } from '#lib/n5/album-path.ts';
  import { updateAlbumInfoMutation } from '#lib/queries/album.query.ts';
  import { executeMutation } from '#lib/queries/client.ts';
  import { Draft } from '#lib/utils/draft.svelte.ts';
  import { Textarea, shortcut } from '@immich/ui';
  import { t } from 'svelte-i18n';

  type Props = {
    id: string;
    albumName: string;
    isEditor: boolean;
    // n5: in the row of the page head, as the design's h1: 24px bold,
    // at most 60% of the row, written in place (Enter keeps it, Esc leaves it)
    inline?: boolean;
  };

  let { id, albumName, isEditor, inline = false }: Props = $props();

  // n5: an album in folders is named "Folder / Album"; edit only the album's own name
  const folder = $derived(folderOf(albumName));
  const newAlbumName = new Draft(() => (folder ? leafOf(albumName) : albumName));

  const handleUpdate = async () => {
    newAlbumName.value = newAlbumName.value.replaceAll('\n', ' ').trim();
    const fullName = folder && newAlbumName.value ? joinAlbumName(folder, newAlbumName.value) : newAlbumName.value;

    if (fullName === albumName) {
      newAlbumName.reset();
      return;
    }

    await executeMutation(
      () => updateAlbumInfoMutation({ error: { toast: 'errors.unable_to_save_album' } }),
      [{ id, updateAlbumDto: { albumName: fullName } }],
      { onSuccess: () => newAlbumName.reset() },
    );
  };

  // n5 (Amber): the title in white (the theme color only marks state), the folder path is in the breadcrumb
  // (a computer: 24px bold, the design's page title)
  const textClasses = 'text-[28px] md:text-2xl md:font-bold font-semibold tracking-tight text-n5-fg';
  const inlineClasses =
    '-ms-0.5 me-1.5 max-w-[60%] flex-none truncate rounded-md px-0.5 text-2xl font-bold tracking-[-0.01em] text-n5-fg outline-none';
</script>

{#if inline && isEditor}
  <h1
    bind:textContent={newAlbumName.value}
    contenteditable="plaintext-only"
    spellcheck="false"
    title={$t('edit_title')}
    class="{inlineClasses} hover:shadow-[inset_0_0_0_1px_var(--n5-line)] focus:text-clip focus:shadow-[inset_0_0_0_1.5px_var(--n5-accent)]"
    onblur={handleUpdate}
    onkeydown={(event) => {
      if (event.key === 'Escape') {
        newAlbumName.reset();
      }
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.blur();
      }
    }}
    data-n5-album-title
  ></h1>
{:else if inline}
  <h1 class={inlineClasses} data-n5-album-title>{newAlbumName.value}</h1>
{:else}
  <div class="mb-2">
    {#if isEditor}
      <Textarea
        bind:value={newAlbumName.value}
        variant="ghost"
        title={$t('edit_title')}
        onblur={handleUpdate}
        placeholder={$t('add_a_title')}
        class={textClasses}
        {@attach shortcut({
          shortcut: { key: 'Enter' },
          onShortcut: (event) => event.currentTarget.blur(),
        })}
      />
    {:else}
      <div class={textClasses}>{newAlbumName.value}</div>
    {/if}
  </div>
{/if}
