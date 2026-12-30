import ProjectExports from '#lib/n5/project/ProjectExports.svelte';
import { exportsState } from '#lib/n5/project/projects.svelte.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { tick } from 'svelte';
import { render } from 'vitest-browser-svelte';

vi.mock('$app/navigation', async () => ({ ...(await import('#test/unit/mocks/app-navigation.ts')), goto: vi.fn() }));

const item = (
  path: string,
  status: 'queued' | 'copying' | 'done' | 'failed',
  copied: number,
  error: string | null = null,
) => ({
  projectId: 'p1',
  project: '青岚&白屿_201510',
  path,
  size: 1000,
  status,
  error,
  copied,
});

describe('ProjectExports', () => {
  const fetchMock = vi.fn(() =>
    Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ running: false, items: [] }) }),
  );

  beforeEach(() => {
    fetchMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    exportsState.data = undefined;
    exportsState.dismissed = false;
    vi.unstubAllGlobals();
  });

  it('shows each copy with its progress while exporting, and can be cancelled', async () => {
    exportsState.data = {
      running: true,
      items: [
        item('素材/2015-10-18/A.MP4', 'done', 1000),
        item('素材/2015-10-18/B.MP4', 'copying', 470),
        item('素材/2015-10-18/C.MP4', 'queued', 0),
      ],
    };
    await render(ProjectExports, {});

    const panel = document.querySelector('[data-n5-exports]')!.textContent!;
    expect(panel).toContain('Exporting to "青岚&白屿_201510" 1/3');
    expect(panel).toContain('Copying 47%');
    expect(panel).toContain('Waiting');
    expect(panel).toContain('Checked');

    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await tick();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/n5/projects/exports/cancel',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('says when it is done (and what failed), and closes', async () => {
    exportsState.data = {
      running: false,
      items: [
        item('素材/2015-10-18/A.MP4', 'done', 1000),
        item('素材/2015-10-18/B.MP4', 'failed', 0, 'source-mismatch'),
      ],
    };
    await render(ProjectExports, {});

    const panel = document.querySelector('[data-n5-exports]')!.textContent!;
    expect(panel).toContain('Export done');
    expect(panel).toContain('1 copied, all checked');
    expect(panel).toContain('1 failed');
    expect(panel).toContain('Failed: source-mismatch');
    expect(screen.getByRole('button', { name: 'Open project' })).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await tick();
    expect(document.querySelector('[data-n5-exports]')).toBeNull();
  });

  it('folds down to its header so it does not cover the photos', async () => {
    exportsState.data = { running: true, items: [item('素材/2015-10-18/A.MP4', 'copying', 100)] };
    await render(ProjectExports, {});

    await fireEvent.click(screen.getByRole('button', { name: 'Fold' }));
    await tick();
    expect(document.querySelector('[data-n5-exports] ul')!.classList).toContain('hidden');
    expect(document.querySelector('[data-n5-exports]')!.textContent).toContain('Exporting to');

    await fireEvent.click(screen.getByRole('button', { name: 'Unfold' }));
    await tick();
    expect(document.querySelector('[data-n5-exports] ul')!.classList).not.toContain('hidden');
  });
});
