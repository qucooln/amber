import ExportPickerModal from '#lib/n5/project/ExportPickerModal.svelte';
import type { Project } from '#lib/n5/project/project-api.ts';
import { projects } from '#lib/n5/project/projects.svelte.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { toastManager } from '@immich/ui';
import { tick } from 'svelte';
import { render } from 'vitest-browser-svelte';

const make = (id: string, name: string, extra: Partial<Project> = {}): Project => ({
  id,
  name,
  files: 4,
  bytes: 2_500_000_000,
  coverAssetId: null,
  updatedAt: '2015-11-26T00:00:00.000Z',
  missing: false,
  ...extra,
});
const highland = make('p1', '青岚&白屿_201510');
const seashore = make('p2', 'Seashore_201509');
const gone = make('p3', '挪走的项目', { missing: true });

const reply = (status: number, value: unknown) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(value) });

const settle = async () => {
  for (let i = 0; i < 8; i++) {
    await tick();
  }
};

describe('ExportPickerModal', () => {
  const fetchMock = vi.fn();
  const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');

  beforeEach(() => {
    projects.list = [highland, seashore, gone];
    fetchMock.mockReset();
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/n5/projects' && init?.method === 'POST') {
        return reply(201, make('p9', JSON.parse(init.body as string).name as string));
      }
      if (url.endsWith('/export')) {
        return reply(200, { queued: 2, skipped: 1, bytes: 10, notAllowed: 0 });
      }
      if (url === '/api/n5/projects/exports') {
        return reply(200, { running: false, items: [] });
      }
      return reply(200, [highland, seashore, gone]);
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lists recent and all projects, leaving out those whose folder is gone', async () => {
    await render(ExportPickerModal, { assetIds: ['a1', 'a2', 'a3'], onClose: vi.fn() });
    await settle();

    expect(screen.getByText('Export 3 to an edit project')).toBeInTheDocument();
    const rows = document.querySelectorAll('[data-n5-project-pick]');
    expect([...rows].map((row) => row.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('青岚&白屿_201510'), expect.stringContaining('Seashore_201509')]),
    );
    expect(document.querySelector('[data-n5-project-pick="p3"]')).toBeNull();
  });

  it('exports to the project picked, says how it went and closes', async () => {
    const onClose = vi.fn();
    const success = vi.spyOn(toastManager, 'success');
    await render(ExportPickerModal, { assetIds: ['a1', 'a2', 'a3'], onClose });
    await settle();

    await fireEvent.click(document.querySelector('[data-n5-project-pick="p1"]')!);
    await settle();

    expect(posts()[0]).toEqual([
      '/api/n5/projects/p1/export',
      expect.objectContaining({ body: JSON.stringify({ assetIds: ['a1', 'a2', 'a3'] }) }),
    ]);
    expect(success).toHaveBeenCalledWith('Exporting 2 to "青岚&白屿_201510", 1 already there were skipped');
    expect(onClose).toHaveBeenCalledWith(expect.objectContaining({ project: highland }));
  });

  it('makes a new project from what was typed, then exports into it', async () => {
    const onClose = vi.fn();
    await render(ExportPickerModal, { assetIds: ['a1'], onClose });
    await settle();

    await fireEvent.input(document.querySelector('input[aria-label="Search projects, or type a new name"]')!, {
      target: { value: '云州_201511' },
    });
    await settle();
    expect(document.querySelector('[data-n5-export-new]')?.textContent).toContain('云州_201511');
    expect(screen.getByText('No project with that name.')).toBeInTheDocument();

    await fireEvent.click(document.querySelector('[data-n5-export-new]')!);
    await settle();

    expect(posts().map(([url]) => url)).toEqual(['/api/n5/projects', '/api/n5/projects/p9/export']);
    expect(onClose).toHaveBeenCalled();
  });

  it('says when there is no room on the disk, and stays open', async () => {
    const onClose = vi.fn();
    const warning = vi.spyOn(toastManager, 'warning');
    fetchMock.mockImplementation((url: string) =>
      url.endsWith('/export') ? reply(400, { message: 'no-space' }) : reply(200, [highland]),
    );
    await render(ExportPickerModal, { assetIds: ['a1'], onClose });
    await settle();

    await fireEvent.click(document.querySelector('[data-n5-project-pick="p1"]')!);
    await settle();

    expect(warning).toHaveBeenCalledWith('Not enough room on the disk for this export');
    expect(onClose).not.toHaveBeenCalled();
  });
});
