<script lang="ts" generics="T extends string">
  import { Icon } from '@immich/ui';

  // n5: a few choices side by side, the chosen one raised; a choice is a
  // word or an icon (with its name as the title)
  interface Props {
    options: { value: T; label: string; icon?: string }[];
    value: T;
    onchange: (value: T) => void;
    name?: string;
  }

  let { options, value, onchange, name }: Props = $props();
</script>

<div role="radiogroup" class="flex h-8 shrink-0 rounded-lg bg-n5-fg/6 p-0.5" data-n5-seg={name}>
  {#each options as option (option.value)}
    <button
      type="button"
      role="radio"
      aria-checked={option.value === value}
      aria-label={option.icon ? option.label : undefined}
      title={option.icon ? option.label : undefined}
      class={[
        'grid min-w-[30px] place-items-center rounded-md px-2.5 text-[12px] font-semibold',
        option.value === value
          ? 'bg-n5-surface-2 text-n5-fg shadow-[0_1px_2px_rgb(0_0_0/0.2),inset_0_0_0_0.5px_var(--n5-line)]'
          : 'text-n5-fg/70 hover:text-n5-fg',
      ]}
      data-v={option.value}
      onclick={() => onchange(option.value)}
    >
      {#if option.icon}<Icon icon={option.icon} size="15" aria-hidden />{:else}{option.label}{/if}
    </button>
  {/each}
</div>
