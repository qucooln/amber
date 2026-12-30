<script lang="ts">
  import AmberMark from './AmberMark.svelte';

  // n5: the Amber logo where Immich showed its own (login, onboarding, shared pages, errors): the mark, and the
  // name beside it for the inline variant. The same props as @immich/ui's Logo
  interface Props {
    variant?: 'icon' | 'inline' | 'stacked';
    size?: 'tiny' | 'small' | 'medium' | 'large' | 'giant' | number;
    class?: string;
  }

  let { variant = 'icon', size = 'medium', class: className = '' }: Props = $props();

  const SIZES = { tiny: 20, small: 24, medium: 32, large: 48, giant: 88 };
  const px = $derived(typeof size === 'number' ? size : SIZES[size]);
</script>

<span class="inline-flex shrink-0 items-center gap-2.5 {className}" role="img" aria-label="Amber" data-n5-logo>
  <AmberMark size={px} />
  {#if variant !== 'icon'}
    <span class="text-[22px] font-semibold tracking-tight text-n5-fg" aria-hidden="true">Amber</span>
  {/if}
</span>
