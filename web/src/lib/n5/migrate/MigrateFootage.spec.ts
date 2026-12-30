import MigrateFootage from '#lib/n5/migrate/MigrateFootage.svelte';
import type { MigrateStatus } from '#lib/n5/migrate/migrate-api.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { modalManager } from '@immich/ui';
import type { Mock } from 'vitest';

const report = (overrides: Partial<MigrateStatus['report']> = {}): MigrateStatus['report'] => ({
  footage: 520,
  footageBytes: 164e9,
  unplanned: 0,
  planned: { count: 410, bytes: 120e9 },
  copied: { count: 0, bytes: 0 },
  existing: { count: 110, bytes: 30e9 },
  failed: [],
  trashed: [],
  renames: [
    {
      from: 'Video_2048613_DJI_20151107145752_0064_D_MP4_..._video_original.mp4',
      to: 'DJI_20151107145752_0064_D.MP4',
      done: false,
    },
  ],
  times: [{ fileName: 'DJI_20151107122253_0009_D.JPG', now: '2015-11-07T04:22:53', name: '2015-11-07T12:22:53' }],
  albums: [{ name: '青岚&白屿', assets: 280, albumId: null }],
  hidden: 0,
  ...overrides,
});
const idle: MigrateStatus['progress'] = {
  phase: 'idle',
  done: 0,
  total: 0,
  bytesDone: 0,
  bytesTotal: 0,
  current: null,
  last: { phase: 'planning', finishedAt: '2015-11-27T02:00:00.000Z', error: null },
};

describe('MigrateFootage', () => {
  let fetchMock: Mock<(url: string, init?: RequestInit) => Promise<Response>>;
  let status: MigrateStatus;
  const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').map(([url]) => url);

  beforeEach(() => {
    status = { progress: idle, report: report(), verify: null };
    fetchMock = vi.fn((url: string, init?: RequestInit) =>
      Promise.resolve(Response.json(init?.method === 'POST' ? { started: url } : status)),
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the plan: what is copied in, what the photo library has, names and times to fix, albums', async () => {
    await renderWithTooltips(MigrateFootage, {});

    await expect.poll(() => document.querySelector('[data-n5-migrate-report]')?.textContent).toContain('410');
    const text = document.querySelector('[data-n5-migrate-report]')!.textContent!;
    expect(text).toContain('To copy in');
    expect(text).toContain('Already in the photo library');
    expect(text).toContain('1 Mimo copies get their camera name back');
    expect(text).toContain('1 get the capture time of their name');
    expect(text).toContain('青岚&白屿 (280)');
    expect(document.querySelector('[data-n5-migrate-last]')?.textContent).toContain('The plan is ready.');
    // nothing to check or hide before the move
    expect(screen.queryByRole('button', { name: 'Check' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Hide the moved footage' })).toBeNull();
  });

  it('asks before moving, then moves', async () => {
    const dialog = vi.spyOn(modalManager, 'showDialog').mockResolvedValue(true as never);
    await renderWithTooltips(MigrateFootage, {});
    await expect.poll(() => screen.queryByRole('button', { name: 'Move' })).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'Move' }));

    expect(dialog).toHaveBeenCalledWith(expect.objectContaining({ prompt: expect.stringContaining('Copy 410 clips') }));
    await expect.poll(() => posts()).toContain('/api/admin/n5/migrate/start');
  });

  it('follows a run under way and can stop it', async () => {
    status = {
      ...status,
      progress: {
        ...idle,
        phase: 'copying',
        done: 12,
        total: 410,
        bytesDone: 3e9,
        bytesTotal: 120e9,
        current: 'DJI_0152_D.MP4',
      },
    };
    await renderWithTooltips(MigrateFootage, {});

    await expect
      .poll(() => document.querySelector('[data-n5-migrate-progress]')?.textContent)
      .toContain('Copying 12/410');
    expect(document.querySelector('[data-n5-migrate-progress]')!.textContent).toContain('DJI_0152_D.MP4');

    await fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await expect.poll(() => posts()).toContain('/api/admin/n5/migrate/cancel');
  });

  it('checks after the move, and hides the moved footage only after asking', async () => {
    status = {
      progress: { ...idle, last: { phase: 'verifying', finishedAt: '2015-11-27T03:00:00.000Z', error: null } },
      report: report({ planned: { count: 0, bytes: 0 }, copied: { count: 410, bytes: 120e9 } }),
      verify: { checked: 520, deep: true, problems: [], albums: [{ name: '青岚&白屿', expected: 280, inAlbum: 280 }] },
    };
    const dialog = vi.spyOn(modalManager, 'showDialog').mockResolvedValue(false as never);
    await renderWithTooltips(MigrateFootage, {});

    await expect
      .poll(() => document.querySelector('[data-n5-migrate-verify]')?.textContent)
      .toContain('All 520 are in the photo library; every file was read');
    expect(document.querySelector('[data-n5-migrate-verify]')!.textContent).toContain(
      '青岚&白屿: 280 of 280 in the album',
    );
    expect(screen.queryByRole('button', { name: 'Move' })).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Hide the moved footage' }));
    expect(dialog).toHaveBeenCalled();
    expect(posts()).not.toContain('/api/admin/n5/migrate/hide');
  });
});
