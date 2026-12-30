<script lang="ts">
  import empty1Url from '#lib/assets/empty-1.svg';
  import empty2Url from '#lib/assets/empty-2.svg';
  import empty3Url from '#lib/assets/empty-3.svg';
  import { Icon } from '@immich/ui';
  import { mdiAccountMultipleOutline, mdiDeleteOutline, mdiImageMultipleOutline, mdiPlus } from '@mdi/js';

  // n5 (Amber): an empty state is a neutral icon, one sentence and at most one action (upstream: a cartoon
  // on a gray card). The same props, so the pages need no change; the picture they pass picks the icon
  interface Props {
    onClick?: undefined | ((event: MouseEvent) => unknown);
    href?: string;
    text: string;
    fullWidth?: boolean;
    src?: string;
    title?: string;
    class?: string;
    // n5: the action's label; with it the action is a white button under the sentence
    actionText?: string;
    icon?: string;
  }

  let {
    onClick = undefined,
    href,
    text,
    fullWidth = false,
    src = empty1Url,
    title,
    class: className,
    actionText,
    icon,
  }: Props = $props();

  const icons: Record<string, string> = {
    [empty1Url]: mdiImageMultipleOutline,
    [empty2Url]: mdiAccountMultipleOutline,
    [empty3Url]: mdiDeleteOutline,
  };
  const shown = $derived(icon ?? icons[src] ?? mdiImageMultipleOutline);
  const wholeClickable = $derived(!!href || (!!onClick && !actionText));
</script>

<svelte:element
  this={href ? 'a' : wholeClickable ? 'button' : 'div'}
  {href}
  {...wholeClickable && onClick ? { onclick: onClick } : {}}
  data-n5-empty
  class={[
    'flex flex-col items-center gap-3 px-6 py-10 text-center',
    fullWidth ? 'w-full' : 'w-full max-w-sm',
    wholeClickable && 'rounded-xl hover:bg-n5-surface',
    className,
  ]}
>
  <span class="flex size-14 items-center justify-center rounded-2xl bg-n5-surface text-n5-muted">
    <Icon icon={shown} size="28" aria-hidden />
  </span>
  {#if title}
    <h2 class="text-[17px] font-semibold text-n5-fg">{title}</h2>
  {/if}
  <p class="text-[14px] leading-relaxed text-n5-muted">{text}</p>
  {#if onClick && actionText}
    <button
      type="button"
      class="mt-1 flex h-10 items-center gap-1.5 rounded-[10px] bg-white px-4 text-[14.5px] font-medium text-black hover:bg-white/90"
      onclick={onClick}
    >
      <Icon icon={mdiPlus} size="18" aria-hidden />{actionText}
    </button>
  {/if}
</svelte:element>
