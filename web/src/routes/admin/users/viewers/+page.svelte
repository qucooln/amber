<script lang="ts">
  import AdminPageLayout from '#lib/components/layouts/AdminPageLayout.svelte';
  import { n5t } from '#lib/n5/i18n.ts';
  import ViewerAccounts from '#lib/n5/viewer-admin/ViewerAccounts.svelte';
  import { Route } from '#lib/route.ts';
  import { t } from 'svelte-i18n';
</script>

<AdminPageLayout
  breadcrumbs={[{ title: $t('admin.user_management'), href: Route.users() }, { title: $n5t('n5_va_title') }]}
>
  <ViewerAccounts />
</AdminPageLayout>
