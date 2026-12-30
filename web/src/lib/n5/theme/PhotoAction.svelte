<script lang="ts">
  import { isEnabled } from '#lib/utils.ts';
  import type { ActionItem } from '@immich/ui';
  import PhotoButton from './PhotoButton.svelte';
  import PhotoIcon from './PhotoIcon.svelte';
  import { photoHint, photoShortcut } from './photo-hint.ts';
  import { daylightTools } from './photo-icons.ts';

  let { action, active }: { action: ActionItem; active?: boolean } = $props();
  const shortcut = $derived(photoShortcut(action.shortcuts));
</script>

{#if action.icon && isEnabled(action)}
  {#if 'href' in action}
    <a
      href={action.href}
      aria-label={action.title}
      title={daylightTools() ? undefined : action.title}
      {@attach daylightTools() ? photoHint(action.title, shortcut) : undefined}
      data-n5-photo-tool
      onclick={(event) => action.onAction?.({ action, event })}
    >
      <PhotoIcon icon={action.icon} />
    </a>
  {:else}
    <PhotoButton
      {active}
      {shortcut}
      icon={action.icon}
      aria-label={action.title}
      onclick={(event) => action.onAction?.({ action, event })}
    />
  {/if}
{/if}
