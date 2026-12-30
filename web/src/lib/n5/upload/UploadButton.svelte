<script lang="ts">
  import { IconButton } from '@immich/ui';
  import { mdiUpload } from '@mdi/js';
  import { n5t } from '../i18n.ts';

  interface Props {
    onFiles: (files: File[]) => void;
  }

  let { onFiles }: Props = $props();

  let input: HTMLInputElement | undefined = $state();

  const picked = () => {
    const files = [...(input?.files ?? [])];
    if (input) {
      input.value = '';
    }
    if (files.length > 0) {
      onFiles(files);
    }
  };
</script>

<IconButton
  shape="round"
  color="secondary"
  variant="ghost"
  aria-label={$n5t('n5_upload')}
  icon={mdiUpload}
  onclick={() => input?.click()}
/>
<input bind:this={input} type="file" multiple class="hidden" data-n5-upload-input onchange={picked} />
