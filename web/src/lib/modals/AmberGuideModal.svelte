<script lang="ts">
  import AmberMark from '#lib/n5/brand/AmberMark.svelte';
  import { n5t, type N5Message } from '#lib/n5/i18n.ts';
  import { CloseButton, Icon, Modal, ModalBody, ModalHeader } from '@immich/ui';
  import { mdiCircleMultipleOutline, mdiMagnify, mdiRuler, mdiStarOutline } from '@mdi/js';
  import { t } from 'svelte-i18n';

  let { onClose }: { onClose: () => void } = $props();
  let shortcuts = $state(false);

  const features: { title: N5Message; description: N5Message; icon: string }[] = [
    { title: 'n5_lens_rings', description: 'n5_guide_rings', icon: mdiCircleMultipleOutline },
    { title: 'n5_guide_ruler', description: 'n5_guide_time', icon: mdiRuler },
    { title: 'n5_nav_search', description: 'n5_guide_search', icon: mdiMagnify },
    { title: 'n5_cull', description: 'n5_guide_cull', icon: mdiStarOutline },
  ];

  const keys: { label: N5Message; key: string }[] = [
    { label: 'n5_desk_search', key: '/' },
    { label: 'n5_guide_sidebar', key: 'Alt + S' },
    { label: 'n5_guide_levels', key: '[  ]' },
    { label: 'n5_guide_pin', key: 'L' },
    { label: 'n5_cull', key: 'C' },
    { label: 'n5_cull_move', key: '←  →' },
    { label: 'n5_cull_pick', key: 'P' },
    { label: 'n5_cull_reject', key: 'X' },
    { label: 'n5_cull_clear', key: 'U' },
    { label: 'n5_cull_stars', key: '0 – 5' },
    { label: 'n5_cull_compare', key: 'G' },
    { label: 'n5_cull_exit', key: 'Esc' },
  ];
</script>

<Modal title={$n5t('n5_guide')} size="medium" {onClose} closeOnBackdropClick focusOnOpen>
  <ModalHeader>
    <div class="flex items-center gap-2.5">
      <AmberMark size={26} />
      <h2 class="grow text-lg font-semibold text-n5-fg">{$n5t('n5_guide')}</h2>
      <CloseButton class="-me-2" onclick={onClose} />
    </div>
  </ModalHeader>
  <ModalBody>
    <div class="text-sm text-n5-fg" data-n5-guide>
      <div class="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-n5-surface p-1">
        {#each [$n5t('n5_guide_start'), $t('keyboard_shortcuts')] as label, index (index)}
          <button
            type="button"
            aria-pressed={index === Number(shortcuts)}
            class="rounded-lg px-3 py-2 text-n5-muted hover:text-n5-fg aria-pressed:bg-n5-bg aria-pressed:text-n5-fg aria-pressed:shadow-sm"
            onclick={() => (shortcuts = index === 1)}
          >
            {label}
          </button>
        {/each}
      </div>
      <div class="h-[min(53dvh,440px)] immich-scrollbar overflow-y-auto pe-2">
        {#if shortcuts}
          <dl>
            {#each keys as { label, key } (label)}
              <div
                class={[
                  'flex items-center justify-between py-1',
                  label === 'n5_cull' && 'mt-2 border-t border-n5-line pt-3',
                ]}
              >
                <dt>{$n5t(label)}</dt>
                <dd>
                  <kbd
                    class="rounded-md border border-n5-line bg-n5-surface px-2 py-0.5 font-mono text-xs whitespace-pre"
                  >
                    {key}
                  </kbd>
                </dd>
              </div>
            {/each}
          </dl>
        {:else}
          {#each features as { title, description, icon } (title)}
            <section class="flex gap-3 border-b border-n5-line py-3 last:border-0">
              <span
                class="grid size-8 shrink-0 place-items-center rounded-lg bg-n5-accent-bg text-n5-accent-deep dark:text-n5-accent-text"
              >
                <Icon {icon} size="18" aria-hidden />
              </span>
              <div>
                <h3 class="mb-1 font-semibold">{$n5t(title)}</h3>
                <p class="leading-relaxed text-n5-muted">{$n5t(description)}</p>
              </div>
            </section>
          {/each}
        {/if}
      </div>
    </div>
  </ModalBody>
</Modal>
