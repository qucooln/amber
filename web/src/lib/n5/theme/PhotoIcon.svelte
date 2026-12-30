<script lang="ts">
  import { Icon, type IconLike } from '@immich/ui';
  import { photoGlyph } from './photo-icons.ts';

  let { icon, size = 20, class: className }: { icon: IconLike; size?: number; class?: string } = $props();
  const glyph = $derived(photoGlyph(icon));
</script>

{#if glyph.path}
  <svg
    class={className}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={glyph.filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    stroke-width={glyph.strokeWidth}
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    data-n5-photo-icon
  >
    <path d={glyph.path} />
  </svg>
{:else}
  <Icon {icon} size={String(size)} class={className} aria-hidden />
{/if}
