import ProjectNav from '#lib/n5/project/ProjectNav.svelte';
import { projects } from '#lib/n5/project/projects.svelte.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { screen } from '#test/unit/n5/dom.ts';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/photos'), route: { id: null } } }));

describe('ProjectNav', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(Response.json(url.endsWith('/exports') ? { running: false, items: [] } : [])),
      ),
    );
  });

  afterEach(() => {
    projects.list = undefined;
    vi.unstubAllGlobals();
  });

  it('starts the edit section with importing a memory card, then the projects', async () => {
    projects.list = [
      {
        id: 'p1',
        name: '青岚&白屿_201510',
        files: 6,
        bytes: 1,
        coverAssetId: null,
        updatedAt: '2015-11-26T00:00:00.000Z',
        missing: false,
      },
    ];
    await renderWithTooltips(ProjectNav, {});

    expect(screen.getByRole('link', { name: 'Import memory card' })).toHaveAttribute('href', '/import');
    expect(screen.getByRole('link', { name: 'Edit projects' })).toHaveAttribute('href', '/projects');
    expect(document.querySelector('[data-n5-project-row="p1"]')).toHaveAttribute('href', '/projects/p1');
  });
});
