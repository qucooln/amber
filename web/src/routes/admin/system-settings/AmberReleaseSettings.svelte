<script lang="ts">
  import { AMBER_RELEASES_URL, AMBER_VERSION } from '#lib/n5/brand/amber.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import { Link } from '@immich/ui';
</script>

<div class="ms-4 mt-4 flex items-center gap-4 text-sm">
  <span>Amber v{AMBER_VERSION}</span>
  <Link href={AMBER_RELEASES_URL}>{$n5t('amberReleases')}</Link>
</div>
