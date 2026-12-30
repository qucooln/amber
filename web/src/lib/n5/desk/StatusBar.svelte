<script lang="ts">
  import { getQueuesLegacy, getStorage } from '@immich/sdk';
  import { onMount } from 'svelte';
  import { locale } from 'svelte-i18n';
  import { n5t } from '../i18n.ts';
  import type { LensLevel } from '../lens/geometry.ts';
  import { lensBar } from '../lens/lens-bar.svelte.ts';
  import { deskStatus } from './desk-status.svelte.ts';
  import { whenText } from './when-text.ts';

  // n5: a quiet bar along the bottom (its d-status): how full the NAS is, the
  // photo library's last backup (how many copies, how many off site: server/src/n5/info/copies.ts), the transcode queue;
  // on the right, the photos' focal length and where they look. Asked for again every few minutes (the queue, while
  // the window shows, every half minute); what cannot be had is left out.
  type Backup = { last: string | null; copies: number; offsite: number; stale: boolean } | null;

  let disk = $state<{ used: number; total: number }>();
  let backup = $state<Backup>();
  let transcode = $state<number>();

  const TB = 1024 ** 4;
  const tb = (bytes: number) => (bytes / TB).toFixed(1);

  const loadSlow = async () => {
    await Promise.all([
      getStorage()
        .then(({ diskUseRaw, diskSizeRaw }) => (disk = { used: diskUseRaw, total: diskSizeRaw }))
        .catch(() => {}),
      fetch('/api/n5/me/status')
        .then((response) => (response.ok ? response.json() : undefined))
        .then((body?: { backup: Backup }) => {
          if (body) {
            backup = body.backup;
          }
        })
        .catch(() => {}),
    ]);
  };
  const loadQueue = () =>
    getQueuesLegacy()
      .then(({ videoConversion }) => {
        const counts = videoConversion.jobCounts;
        transcode = counts.active + counts.waiting + counts.delayed;
      })
      // not an administrator: no queue to show
      .catch(() => (transcode = undefined));

  onMount(() => {
    void loadSlow();
    void loadQueue();
    const slow = setInterval(() => void loadSlow(), 5 * 60_000);
    const queue = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadQueue();
      }
    }, 30_000);
    return () => {
      clearInterval(slow);
      clearInterval(queue);
    };
  });

  // today 03:12, yesterday 03:12, or the date
  const when = (iso: string) => whenText(iso, (key, values) => $n5t(key, values), $locale ?? undefined);

  const LEVEL: Record<LensLevel, 'n5_lens_rings' | 'n5_lens_year' | 'n5_lens_month' | 'n5_lens_day'> = {
    rings: 'n5_lens_rings',
    year: 'n5_lens_year',
    month: 'n5_lens_month',
    all: 'n5_lens_day',
  };
</script>

<footer class="n5-status" data-n5-status>
  {#if disk}
    <span data-n5-status-disk>
      NAS<span class="meter"><i style:width="{(disk.used / disk.total) * 100}%"></i></span>{tb(disk.used)} / {tb(
        disk.total,
      )} TB
    </span>
  {/if}
  {#if backup !== undefined}
    <span data-n5-status-backup>
      <span class="dot" data-stale={!backup || backup.stale}></span>
      {#if backup?.last}
        {[
          $n5t('n5_status_backup', { time: when(backup.last) }),
          $n5t('n5_status_copies', { count: backup.copies }),
          backup.offsite > 0 ? $n5t('n5_status_offsite', { count: backup.offsite }) : $n5t('n5_status_no_offsite'),
          backup.stale ? $n5t('n5_status_stale') : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      {:else}
        {$n5t('n5_status_backup_none')}
      {/if}
    </span>
  {/if}
  {#if transcode !== undefined}
    <span data-n5-status-transcode>
      {transcode > 0 ? $n5t('n5_status_transcode', { count: transcode }) : $n5t('n5_status_transcode_idle')}
    </span>
  {/if}
  <span class="sp"></span>
  {#if lensBar.goTo}
    <span data-n5-status-focal>
      {$n5t('n5_status_focal')} <b>{$n5t(LEVEL[lensBar.level])}</b>{deskStatus.place ? ` · ${deskStatus.place}` : ''}
    </span>
  {/if}
</footer>

<style>
  .n5-status {
    display: flex;
    flex: none;
    align-items: center;
    gap: 18px;
    height: 30px;
    padding: 0 14px;
    border-top: 0.5px solid var(--n5-line);
    font-size: 11.5px;
    color: var(--n5-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .n5-status b {
    color: var(--n5-fg);
  }
  .meter {
    display: inline-block;
    width: 64px;
    height: 5px;
    margin: 0 6px;
    overflow: hidden;
    vertical-align: 1px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--n5-fg) 12%, transparent);
  }
  .meter i {
    display: block;
    height: 100%;
    background: var(--n5-muted);
  }
  .sp {
    flex: 1;
  }
  .dot {
    display: inline-block;
    width: 6px;
    height: 6px;
    margin-right: 6px;
    vertical-align: 1px;
    border-radius: 50%;
    background: #5fb37a;
  }
  .dot[data-stale='true'] {
    background: var(--n5-accent);
  }
</style>
