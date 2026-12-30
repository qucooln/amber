import { emptyFilter } from '../footage/footage-filter.ts';
import { photoFilterParams, relaxField, withoutPanelChips } from './photo-filters.ts';
import { parseQuery } from './photo-query.ts';

describe('photo filters on desktop and phone', () => {
  it('relaxes a camera from both the search and the list, leaving the other dates alone', () => {
    const filter = { ...emptyFilter(), q: '2024 X100V', camera: ['Z8'], month: ['2024-01'], fps: ['60'] };
    const chips = parseQuery(filter.q, { people: [], places: [], cameras: ['X100V'] });
    const { next, labels } = relaxField(filter, chips, 'cameras');
    expect(next).toEqual({ ...filter, q: '2024', camera: [] });
    expect(labels).toEqual(['X100V']);
    expect(relaxField(filter, chips, 'ids').next).toEqual({ ...filter, fps: [] });
  });

  it('removes a person without leaving the album or clearing favorites', () => {
    const base = new URLSearchParams('album=a&person=one&person=two&place=p&mark=fav');
    const params = photoFilterParams(emptyFilter(), true, base, 'people');
    expect(params.toString()).toBe('album=a&place=p&mark=fav');
  });

  it('keeps album scope and independent marks when clearing the panel', () => {
    const previous = new URLSearchParams('mark=pick&mark=fav&mark=r5&album=first&album=second&at=old&camera=X100V');
    const next = photoFilterParams({ ...emptyFilter(), q: '2024 sunset' }, false, previous);
    expect(next.getAll('mark')).toEqual(['pick', 'r5']);
    expect(next.getAll('album')).toEqual(['first', 'second']);
    expect(next.get('q')).toBe('2024 sunset');
    expect(next.has('at')).toBe(false);
    expect(next.has('camera')).toBe(false);
    expect(previous.has('at')).toBe(true);
  });

  it('keeps multiple camera and date choices and writes a favorite only once', () => {
    const filter = { ...emptyFilter(), camera: ['A', 'B'], month: ['2024-05', '2024-06'], duration: ['lt10'] };
    const params = photoFilterParams(filter, true, new URLSearchParams('mark=fav'));
    expect(params.getAll('camera')).toEqual(filter.camera);
    expect(params.getAll('month')).toEqual(filter.month);
    expect(params.getAll('duration')).toEqual(filter.duration);
    expect(params.getAll('mark')).toEqual(['fav']);
  });

  it('recognizes bilingual type aliases and only clears places offered as shortcuts', () => {
    const q = '2024 合肥 武汉 影片 live photos 日落';
    const chips = parseQuery(q, { people: [], places: ['合肥', '武汉'], cameras: [] });
    expect(withoutPanelChips({ ...emptyFilter(), q }, chips, ['合肥'])).toBe('2024 武汉 日落');
  });
});
