<script lang="ts">
  import { Icon } from '@immich/ui';
  import { mdiChevronLeft, mdiChevronRight } from '@mdi/js';
  import { n5t } from '../i18n.ts';

  // n5: the way back of a page under a tab, for pages with a header of their own (an album, a person): «‹ parent» on a
  // phone, a back button and the breadcrumb (ending with the page itself) on a desktop. PageHeader does the same from the nav model
  interface Props {
    crumbs: { href: string; label: string }[];
    current?: string;
  }

  let { crumbs, current }: Props = $props();
  const back = $derived(crumbs.at(-1));
</script>

{#if back}
  <a data-n5-back href={back.href} class="-ms-2 flex h-11 w-fit items-center gap-0.5 pe-2 text-[15px] md:hidden">
    <Icon icon={mdiChevronLeft} size="1.5em" aria-hidden />{back.label}
  </a>
{/if}
<div class="hidden items-center pb-2 md:flex">
  <!-- n5: on a computer too a button back, before the way there (the user: «no way back from an album») -->
  {#if back}
    <a
      data-n5-back-desk
      href={back.href}
      title={back.label}
      aria-label={$n5t('n5_nav_back')}
      class="-ms-1.5 me-1.5 flex size-7 items-center justify-center rounded-full border border-n5-line text-n5-fg hover:bg-n5-fg/7"
    >
      <Icon icon={mdiChevronLeft} size="1.3em" aria-hidden />
    </a>
  {/if}
  <nav
    data-n5-breadcrumb
    aria-label={$n5t('n5_nav_back')}
    class="flex min-w-0 items-center gap-1 text-[13px] text-n5-muted"
  >
    {#each crumbs as crumb, index (crumb.href)}
      {#if index > 0}<Icon icon={mdiChevronRight} size="1.1em" aria-hidden />{/if}
      <a href={crumb.href} class="hover:text-n5-fg">{crumb.label}</a>
    {/each}
    {#if current}
      <Icon icon={mdiChevronRight} size="1.1em" aria-hidden />
      <span class="truncate text-n5-fg">{current}</span>
    {/if}
  </nav>
</div>
