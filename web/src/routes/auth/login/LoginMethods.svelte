<script lang="ts">
  import { n5t } from '#lib/n5/i18n.ts';
  import { Route } from '#lib/route.ts';
  import { t } from 'svelte-i18n';

  let { username = false }: { username?: boolean } = $props();
  const option =
    'rounded-lg px-3 py-2 text-center text-sm font-medium text-n5-muted hover:text-n5-fg aria-[current=page]:bg-n5-bg aria-[current=page]:text-n5-fg aria-[current=page]:shadow-sm';
</script>

<nav aria-label={$t('login')} class="grid grid-cols-2 gap-1 rounded-xl bg-n5-fg/5 p-1">
  <a data-sveltekit-reload href={Route.login()} aria-current={username ? undefined : 'page'} class={option}>
    {$n5t('n5_gallery_regular')}
  </a>
  <a data-sveltekit-reload href={Route.viewerGallery()} aria-current={username ? 'page' : undefined} class={option}>
    {$n5t('n5_gallery_login')}
  </a>
</nav>
