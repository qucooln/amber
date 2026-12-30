<script lang="ts">
  import { Field, Switch } from '@immich/ui';
  import { n5t } from '../i18n.ts';
  import { showLibraryBadges } from './library-badges.svelte.ts';

  // n5: account settings, app settings: the camera badges on photo library thumbnails
</script>

<Field label={$n5t('n5_library_badges_setting')} description={$n5t('n5_library_badges_setting_description')}>
  <Switch bind:checked={$showLibraryBadges} />
</Field>
