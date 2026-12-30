<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    onClick: (e: MouseEvent) => void;
    label: string;
    children?: Snippet;
  }

  let { onClick, label, children }: Props = $props();
</script>

<!-- n5: data-n5-viewer-nav, a swipe may start on it (lib/n5/viewer/viewer-motion.svelte.ts) -->
<button
  type="button"
  data-n5-viewer-nav
  class="mx-3 my-auto grid size-10 place-items-center rounded-full"
  aria-label={label}
  onclick={onClick}
>
  {@render children?.()}
</button>
