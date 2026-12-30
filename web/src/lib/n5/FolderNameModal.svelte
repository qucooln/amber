<script lang="ts">
  import { Field, FormModal, Input } from '@immich/ui';
  import { mdiFolderOutline } from '@mdi/js';

  // n5: asks for one name (new album in a folder, folder rename, collection name)
  type Props = {
    title: string;
    label: string;
    submitText: string;
    value?: string;
    icon?: string;
    onClose: (value?: string) => void;
  };

  const { title, label, submitText, value = '', icon = mdiFolderOutline, onClose }: Props = $props();

  let name = $state(value);

  const onSubmit = () => {
    if (name.trim()) {
      onClose(name.trim());
    }
  };
</script>

<FormModal {title} {icon} size="small" {submitText} onClose={() => onClose()} {onSubmit}>
  <Field {label}>
    <Input bind:value={name} />
  </Field>
</FormModal>
