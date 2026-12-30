<script lang="ts">
  import { createQuery } from '#lib/queries/client.ts';
  import { getServerConfigQuery } from '#lib/queries/server-info.query.ts';
  import { websocketStore } from '#lib/stores/websocket.ts';
  import { maintenanceShouldRedirect } from '#lib/utils/maintenance.ts';
  import { Modal, ModalBody } from '@immich/ui';
  import { t } from 'svelte-i18n';

  type Props = {
    onClose: () => void;
  };

  const { onClose }: Props = $props();
  const { serverRestarting } = websocketStore;
  const config = createQuery(() => ({ ...getServerConfigQuery(), refetchInterval: 3000 }));

  $effect(() => {
    if (!$serverRestarting || !config.isFetchedAfterMount || !config.isSuccess) return;
    const target = $serverRestarting.isMaintenanceMode;
    if (config.data.maintenanceMode === target && maintenanceShouldRedirect(target, location)) {
      location.reload();
    }
  });
</script>

<Modal size="small" title={$t('server_restarting_title')} {onClose} icon={false}>
  <ModalBody>
    <div class="font-medium">{$t('server_restarting_description')}</div>
  </ModalBody>
</Modal>
