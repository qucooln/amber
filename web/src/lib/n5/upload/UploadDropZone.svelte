<script lang="ts">
  import type { Snippet } from 'svelte';
  import { n5t } from '../i18n.ts';

  interface Props {
    // where the files go, as the overlay says it
    target: string;
    onFiles: (files: File[]) => void;
    class?: string;
    children: Snippet;
  }

  let { target, onFiles, class: className = '', children }: Props = $props();

  let dragging = $state(false);

  const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

  // stopped here, so upstream's "drop anywhere to upload to the photo library" never sees files dropped on footage
  const over = (event: DragEvent) => {
    if (!hasFiles(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    dragging = true;
  };

  const leave = (event: DragEvent) => {
    event.stopPropagation();
    if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) {
      dragging = false;
    }
  };

  const drop = (event: DragEvent) => {
    if (!hasFiles(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    dragging = false;
    // folders come through as empty entries without a type: only files
    const files = [...(event.dataTransfer?.files ?? [])].filter((file) => file.size > 0 || file.type !== '');
    if (files.length > 0) {
      onFiles(files);
    }
  };
</script>

<div
  class="relative {className}"
  role="region"
  aria-label={$n5t('n5_upload')}
  data-n5-drop-zone
  ondragenter={over}
  ondragover={over}
  ondragleave={leave}
  ondrop={drop}
>
  {@render children()}
  {#if dragging}
    <div
      class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-primary/10"
      data-n5-drop-overlay
    >
      <p class="rounded-full bg-light px-4 py-2 text-sm font-medium text-primary shadow-sm">
        {$n5t('n5_upload_drop', { name: target })}
      </p>
    </div>
  {/if}
</div>
