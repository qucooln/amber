import { inLibrary, navEntry } from './nav-model.ts';

const UUID = '7c1e2f4a-93b6-4d08-a5e1-6b2f0c9d3e47';

describe('the navigation model', () => {
  it('has two tab roots: the photos and the collections', () => {
    expect(navEntry('/photos')).toMatchObject({ tab: 'photos', level: 'root' });
    expect(navEntry('/library')).toMatchObject({ tab: 'library', level: 'root' });
  });

  it.each([
    ['/albums', 'library', '/library'],
    ['/explore', 'library', '/library'],
    ['/favorites', 'library', '/library'],
    [`/albums/${UUID}`, 'library', '/albums'],
    ['/albums/folder/Traveling', 'library', '/albums'],
    ['/people', 'library', '/library'],
    [`/people/${UUID}`, 'library', '/people'],
    ['/places', 'library', '/library'],
    ['/map', 'library', '/library'],
    ['/recently-added', 'library', '/library'],
    ['/archive', 'library', '/library'],
    ['/trash', 'library', '/library'],
    ['/locked', 'library', '/library'],
    ['/tags', 'library', '/library'],
    ['/folders', 'library', '/library'],
    ['/sharing', 'library', '/library'],
    ['/shared-links', 'library', '/library'],
    ['/utilities', 'library', '/library'],
    ['/utilities/duplicates', 'library', '/utilities'],
    ['/import', 'library', '/library'],
    ['/memories', 'library', '/library'],
    ['/settings', 'library', '/library'],
    ['/settings/accent', 'library', '/settings'],
    ['/user-settings', 'library', '/settings'],
  ])('puts %s under the %s tab, back to %s', (path, tab, parent) => {
    expect(navEntry(path)).toMatchObject({ tab, level: 'child', parent: { href: parent } });
  });

  it.each([
    `/photos/${UUID}`,
    `/favorites/photos/${UUID}`,
    `/albums/${UUID}/photos/${UUID}`,
    `/memories/${UUID}`,
    '/search',
  ])('makes %s a full-screen task (no tab bar)', (path) => {
    expect(navEntry(path)?.level).toBe('task');
  });

  it('knows nothing of pages outside the user area', () => {
    expect(navEntry('/admin/users')).toBeUndefined();
    expect(navEntry('/auth/login')).toBeUndefined();
    expect(navEntry('/s/some-link')).toBeUndefined();
  });
});

describe('search', () => {
  it('is a full-screen task while typing, and its results a page under the photos', () => {
    expect(navEntry('/search')).toMatchObject({ tab: 'photos', level: 'task' });
    expect(navEntry('/search', '?query=%7B%22query%22%3A%22sunset%22%7D')).toMatchObject({
      tab: 'photos',
      level: 'child',
      parent: { href: '/photos' },
    });
    expect(navEntry(`/search/photos/${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}`, '?query=x')).toMatchObject({
      level: 'task',
    });
  });
});

describe('the collections tab', () => {
  it('opens a place’s photos under itself, and goes back to it; the same search from the photos stays there', () => {
    const place = inLibrary('/search?query=%7B%22city%22%3A%22V%C3%ADk%22%7D');
    expect(place).toBe('/search?query=%7B%22city%22%3A%22V%C3%ADk%22%7D&in=library');
    const [pathname, search] = place.split('?', 2);
    expect(navEntry(pathname, `?${search}`)).toMatchObject({
      tab: 'library',
      level: 'child',
      parent: { href: '/library' },
    });
    expect(navEntry('/search', '?query=%7B%22city%22%3A%22V%C3%ADk%22%7D')).toMatchObject({ tab: 'photos' });
  });

  it('has the edit projects, a project going back to them', () => {
    expect(navEntry('/projects')).toMatchObject({ tab: 'library', level: 'child', parent: { href: '/library' } });
    expect(navEntry(`/projects/${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}`)).toMatchObject({
      tab: 'library',
      parent: { href: '/projects' },
    });
  });
});
