<script lang="ts">
  import type { IconLike } from '@immich/ui';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import PhotoIcon from './PhotoIcon.svelte';
  import { photoHint } from './photo-hint.ts';
  import { daylightTools, photoGlyph } from './photo-icons.ts';

  type Props = HTMLButtonAttributes & { icon: IconLike; active?: boolean; shortcut?: string; 'aria-label': string };
  let { icon, active, shortcut, 'aria-label': label, title = label, ...props }: Props = $props();
  const glyph = $derived(photoGlyph(icon));
</script>

<button
  type="button"
  {...props}
  title={daylightTools() ? undefined : title}
  {@attach daylightTools() ? photoHint(title ?? label, shortcut) : undefined}
  aria-label={label}
  aria-pressed={active}
  data-n5-photo-tool
  data-n5-favorite={glyph.favorite || undefined}
  data-danger={glyph.danger || undefined}
>
  <PhotoIcon {icon} />
</button>
