<script lang="ts">
  import PhotoIcon from '#lib/n5/theme/PhotoIcon.svelte';
  import { photoShortcut } from '#lib/n5/theme/photo-hint.ts';
  import { daylightTools, photoGlyph, photoTools } from '#lib/n5/theme/photo-icons.ts';
  import { optionClickCallbackStore, selectedIdStore } from '#lib/stores/context-menu.store.ts';
  import {
    Icon,
    shortcutLabel as computeShortcutLabel,
    navigateTo,
    shortcuts,
    type ActionItem,
    type IconLike,
    type Shortcut,
  } from '@immich/ui';
  import { getContext } from 'svelte';

  type OnClick = (event: KeyboardEvent | MouseEvent) => void;

  type ButtonProps = {
    onClick: OnClick;
    href?: never;
  };

  type LinkProps = {
    onClick?: OnClick;
    href: string;
  };

  type Props = (ButtonProps | LinkProps) & {
    text: string;
    subtitle?: string;
    icon?: IconLike;
    activeColor?: string;
    textColor?: string;
    disabled?: boolean;
    shortcut?: Shortcut | null;
    shortcutLabel?: string;
    actionShortcuts?: ActionItem['shortcuts'];
  };

  let {
    text,
    subtitle = '',
    icon,
    // n5: themed like the app's own menus (upstream: light gray in dark mode too)
    activeColor = 'bg-subtle',
    textColor = 'text-dark',
    onClick,
    href,
    disabled = false,
    shortcut = null,
    shortcutLabel = '',
    actionShortcuts,
  }: Props = $props();

  const photo = getContext<boolean>(photoTools);
  const id = $props.id();
  const isActive = $derived($selectedIdStore === id);
  const label = $derived(shortcutLabel || (shortcut ? computeShortcutLabel(shortcut) : ''));

  const hint = $derived(photo && !disabled && !label && daylightTools() ? photoShortcut(actionShortcuts) : undefined);

  const handleClick = (event: MouseEvent) => {
    if (disabled) {
      return;
    }

    // eslint-disable-next-line unicorn/no-optional-chaining-on-undeclared-variable
    $optionClickCallbackStore?.();
    onClick?.(event);
  };

  const handleShortcut = (event: KeyboardEvent) => {
    onClick?.(event);
    if (href) {
      void navigateTo(href);
    }
  };
</script>

<svelte:window {@attach shortcuts(shortcut && !disabled ? [{ shortcut, onShortcut: handleShortcut }] : [])} />

<li role="none">
  <svelte:element
    this={href ? 'a' : 'button'}
    {id}
    href={disabled ? undefined : href}
    type={href ? undefined : 'button'}
    role="menuitem"
    aria-label={hint ? text : undefined}
    data-sun-key={hint}
    data-active={(photo && isActive) || undefined}
    data-danger={(photo && icon && photoGlyph(icon).danger) || undefined}
    tabindex="-1"
    aria-disabled={disabled}
    onclick={handleClick}
    onmouseenter={() => ($selectedIdStore = id)}
    onmouseleave={() => ($selectedIdStore = undefined)}
    class={[
      'flex w-full items-center gap-2 p-4 text-start text-sm font-medium focus:ring-2 focus:outline-none focus:ring-inset',
      textColor,
      disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
      isActive && !disabled ? activeColor : 'bg-slate-100',
    ]}
  >
    {#if icon}
      {#if photo}<PhotoIcon {icon} size={18} />{:else}<Icon {icon} aria-hidden size="18" />{/if}
    {/if}
    <span class="w-full">
      <span class="flex justify-between">
        {text}
        {#if label}
          <span class="ps-4 text-gray-500">{label}</span>
        {/if}
      </span>
      {#if subtitle}
        <span class="block text-xs text-gray-500">{subtitle}</span>
      {/if}
    </span>
  </svelte:element>
</li>
