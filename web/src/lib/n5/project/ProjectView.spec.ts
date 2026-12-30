import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
import ProjectView from '#lib/n5/project/ProjectView.svelte';
import type { ProjectDetail } from '#lib/n5/project/project-api.ts';
import { factory } from '#test/unit/factories.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { AssetTypeEnum } from '@immich/sdk';
import { toastManager } from '@immich/ui';
import { tick } from 'svelte';

vi.mock('$app/state', () => ({
  page: { url: new URL('http://localhost/projects/p1'), route: { id: '/(user)/projects/[projectId=id]' } },
}));
vi.mock('$app/navigation', async () => ({ ...(await import('#test/unit/mocks/app-navigation.ts')), goto: vi.fn() }));

const clip = (id: string, day: string) =>
  factory.asset({
    id,
    type: AssetTypeEnum.Video,
    originalFileName: `${id}.MP4`,
    localDateTime: `${day}T10:00:00.000Z`,
  });

const project: ProjectDetail = {
  id: 'p1',
  name: '青岚&白屿_201510',
  files: 2,
  bytes: 3_000_000_000,
  coverAssetId: 'a',
  updatedAt: '2015-11-26T00:00:00.000Z',
  missing: false,
  items: [
    { path: '素材/2015-10-18/a.MP4', assetId: 'a', size: 1, status: 'done', error: null, gone: false },
    { path: '素材/2015-10-18/b.MP4', assetId: 'b', size: 1, status: 'done', error: null, gone: true },
    { path: '素材/2015-10-17/c.MP4', assetId: 'c', size: 1, status: 'copying', error: null, gone: false },
  ],
  assets: [clip('a', '2015-10-18'), clip('b', '2015-10-18'), clip('c', '2015-10-17')],
  otherFiles: 12,
};

const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await tick();
  }
};

describe('ProjectView', () => {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve(url.endsWith('/files/delete') ? { deleted: 1 } : []),
    }),
  );

  beforeEach(() => {
    fetchMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    assetMultiSelectManager.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows where the folder is, what is in it and what is wrong with it', async () => {
    await renderWithTooltips(ProjectView, { project, onReload: vi.fn() });
    await settle();

    expect(screen.getByText('青岚&白屿_201510')).toBeInTheDocument();
    const info = document.querySelector('[data-n5-project-info]')!.textContent!;
    expect(info).toContain('1 copies are not in the folder any more');
    expect(info).toContain('12 other files (not exported from the photo library)');
    await vi.waitFor(() => {
      const flags = [...document.querySelectorAll('[data-n5-project-flag]')].map((flag) => flag.textContent?.trim());
      expect(flags.toSorted()).toEqual(['Copying', 'Gone']);
    });
  });

  it('displays and copies the same path relative to the projects root', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const success = vi.spyOn(toastManager, 'success');
    await renderWithTooltips(ProjectView, { project, onReload: vi.fn() });
    await settle();

    const path = './青岚&白屿_201510';
    expect(document.querySelector('[data-n5-project-view]')!.textContent).toContain(path);
    await fireEvent.click(screen.getByRole('button', { name: 'Copy path' }));
    await settle();
    expect(writeText).toHaveBeenCalledWith(path);
    expect(success).toHaveBeenCalledWith('Copied ' + path);
  });

  it('reports a clipboard failure instead of confirming an unsuccessful copy', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('Denied'));
    const success = vi.spyOn(toastManager, 'success');
    const danger = vi.spyOn(toastManager, 'danger');
    await renderWithTooltips(ProjectView, { project, onReload: vi.fn() });
    await settle();

    await fireEvent.click(screen.getByRole('button', { name: 'Copy path' }));
    await settle();
    expect(success).not.toHaveBeenCalled();
    expect(danger).toHaveBeenCalledWith('errors.unable_to_copy_to_clipboard');
  });

  it('says so when the folder is gone', async () => {
    await renderWithTooltips(ProjectView, { project: { ...project, missing: true }, onReload: vi.fn() });
    await settle();

    const info = document.querySelector('[data-n5-project-info]')!.textContent;
    expect(info).toContain('The folder of this project is gone');
    expect(info).toContain('Put it back under Edit projects');
  });

  it('deletes the copies chosen after asking, not what is still being copied', async () => {
    const onReload = vi.fn();
    await renderWithTooltips(ProjectView, { project, onReload });
    await settle();
    assetMultiSelectManager.selectAssets(['a', 'c'].map((id) => factory.timelineAsset({ id })));
    await settle();

    await fireEvent.click(screen.getByRole('button', { name: 'Delete copies' }));
    await vi.waitFor(() =>
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Delete these 1 copies'),
    );
    const confirm = [...document.querySelectorAll('[role="dialog"] button')].find(
      (button) => button.textContent?.trim() === 'Delete copies',
    )!;
    await fireEvent.click(confirm);
    await settle();

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/n5/projects/p1/files/delete',
      expect.objectContaining({ body: JSON.stringify({ paths: ['素材/2015-10-18/a.MP4'] }) }),
    );
    expect(onReload).toHaveBeenCalled();
  });

  it('says why nothing happens when only copies still being copied are chosen', async () => {
    const warning = vi.spyOn(toastManager, 'warning');
    await renderWithTooltips(ProjectView, { project, onReload: vi.fn() });
    await settle();
    assetMultiSelectManager.selectAssets([factory.timelineAsset({ id: 'c' })]);
    await settle();

    await fireEvent.click(screen.getByRole('button', { name: 'Delete copies' }));
    await settle();

    expect(warning).toHaveBeenCalledWith('Copies still waiting or being copied cannot be deleted yet');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/n5/projects/p1/files/delete', expect.anything());
  });
});
