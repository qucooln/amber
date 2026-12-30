<script lang="ts">
  import { AMBER_RELEASES_URL, AMBER_REPOSITORY_URL } from '#lib/n5/brand/amber.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import { type ServerAboutResponseDto } from '@immich/sdk';
  import { Heading, Icon, Link, Modal, ModalBody, Stack, Text } from '@immich/ui';
  import { mdiBugOutline, mdiFaceAgent, mdiGit, mdiGithub, mdiInformationOutline } from '@mdi/js';
  import { type SimpleIcon } from 'simple-icons';
  import { t } from 'svelte-i18n';

  type Props = {
    onClose: () => void;
    info: ServerAboutResponseDto;
  };

  const { onClose, info }: Props = $props();
  const isThirdParty = $derived(
    info.thirdPartyBugFeatureUrl ||
      info.thirdPartySourceUrl ||
      info.thirdPartyDocumentationUrl ||
      info.thirdPartySupportUrl,
  );
</script>

{#snippet link(url: string | undefined, icon: string | SimpleIcon, text: string)}
  {#if url}
    <div class="flex gap-2">
      <Icon {icon} size="1.5em" />
      <Link href={url} class="text-sm text-primary">{text}</Link>
    </div>
  {/if}
{/snippet}

<Modal title={$t('support_and_feedback')} {onClose} size="small">
  <ModalBody>
    {#if isThirdParty}
      <Heading size="tiny">{$t('third_party_resources')}</Heading>
      <Text>{$t('support_third_party_description')}</Text>
      <Stack class="my-5">
        {@render link(info.thirdPartyDocumentationUrl, mdiInformationOutline, $t('documentation'))}
        {@render link(info.thirdPartySourceUrl, mdiGit, $t('source'))}
        {@render link(info.thirdPartySupportUrl, mdiFaceAgent, $t('support'))}
        {@render link(info.thirdPartyBugFeatureUrl, mdiBugOutline, $t('bugs_and_feature_requests'))}
      </Stack>
    {/if}

    <Heading size="tiny">Amber</Heading>
    <Text>{$n5t('amberUpdatePolicy')}</Text>
    <Stack class="mt-5">
      {@render link(AMBER_RELEASES_URL, mdiInformationOutline, $n5t('amberReleases'))}
      {@render link(AMBER_REPOSITORY_URL, mdiGithub, $t('source'))}
      {@render link(`${AMBER_REPOSITORY_URL}/issues`, mdiBugOutline, $t('bugs_and_feature_requests'))}
    </Stack>
  </ModalBody>
</Modal>
