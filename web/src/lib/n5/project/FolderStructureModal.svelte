<script lang="ts">
  import { getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { Icon, Modal, ModalBody } from '@immich/ui';
  import { mdiFileOutline, mdiFolderOutline } from '@mdi/js';
  import { n5t } from '../i18n.ts';
  import { projectPath, type ProjectDetail } from './project-api.ts';

  // n5: what the project folder looks like in the file explorer: 素材 and 照片 by day, then the folders for the edit
  type Props = { project: ProjectDetail; onClose: () => void };

  const { project, onClose }: Props = $props();

  const size = (bytes: number) => {
    const [value, unit] = getBytesWithUnit(bytes);
    return `${value} ${unit}`;
  };

  const copies = $derived(project.items.filter(({ status, gone }) => status === 'done' && !gone));
  type File = { name: string; size: number };
  // 素材 / 照片 -> day -> files; plain objects, rebuilt by the derived each time
  const groups = $derived.by(() => {
    // 素材 and 照片 are made with the project, so they are there even when empty
    const top: Record<string, Record<string, File[]>> = { 素材: {}, 照片: {} };
    for (const item of copies) {
      const [dir, day, ...rest] = item.path.split('/');
      const days = (top[dir] ??= {});
      const key = rest.length > 0 ? day : '';
      (days[key] ??= []).push({ name: rest.at(-1) ?? day, size: item.size });
    }
    return Object.entries(top).map(([dir, days]) => {
      let count = 0;
      for (const files of Object.values(days)) {
        count += files.length;
      }
      return { dir, count, days: Object.entries(days).sort(([a], [b]) => a.localeCompare(b)) };
    });
  });
</script>

<Modal title={$n5t('n5_folder_structure')} size="medium" {onClose}>
  <ModalBody>
    <p class="mb-3 text-sm text-gray-500 dark:text-gray-400">{$n5t('n5_folder_structure_hint')}</p>
    <div class="rounded-xl border border-gray-200 p-3 font-mono text-sm dark:border-gray-700" data-n5-folder-tree>
      <p class="flex items-center gap-1.5 font-semibold">
        <Icon icon={mdiFolderOutline} size="1.1em" aria-hidden />{projectPath(project.name)}
      </p>
      <div class="ps-5">
        {#each groups as group (group.dir)}
          <details open>
            <summary class="flex cursor-pointer items-center gap-1.5 py-0.5">
              <Icon icon={mdiFolderOutline} size="1.1em" aria-hidden />{group.dir}
              <span class="font-sans text-xs text-gray-500">{group.count}</span>
            </summary>
            <div class="ps-5">
              {#each group.days as [day, files] (day)}
                <details>
                  <summary class="flex cursor-pointer items-center gap-1.5 py-0.5">
                    <Icon icon={mdiFolderOutline} size="1.1em" aria-hidden />{day}
                    <span class="font-sans text-xs text-gray-500">{files.length}</span>
                  </summary>
                  <div class="ps-5">
                    {#each files as file (file.name)}
                      <p class="flex items-center gap-1.5 py-0.5">
                        <Icon icon={mdiFileOutline} size="1.1em" class="shrink-0" aria-hidden />
                        <span class="min-w-0 truncate">{file.name}</span>
                        <span class="shrink-0 font-sans text-xs text-gray-500">{size(file.size)}</span>
                      </p>
                    {/each}
                  </div>
                </details>
              {/each}
            </div>
          </details>
        {/each}
        {#each ['LUT', '工程', '导出'] as dir (dir)}
          <p class="flex items-center gap-1.5 py-0.5"><Icon icon={mdiFolderOutline} size="1.1em" aria-hidden />{dir}</p>
        {/each}
        <p class="flex items-center gap-1.5 py-0.5">
          <Icon icon={mdiFileOutline} size="1.1em" aria-hidden />素材清单.csv
        </p>
      </div>
      {#if project.otherFiles > 0}
        <p class="mt-2 font-sans text-xs text-gray-500">{$n5t('n5_project_others', { count: project.otherFiles })}</p>
      {/if}
    </div>
  </ModalBody>
</Modal>
