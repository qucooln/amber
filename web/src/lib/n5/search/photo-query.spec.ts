import { conditionsOf, parseQuery, queryWithout, type QueryVocabulary } from './photo-query.ts';

const vocabulary: QueryVocabulary = {
  places: ['合肥', '安徽', '冰岛', '雷克雅未克', 'Paris', 'Italy', '中国'],
  people: [
    { id: 'p-ming', name: '小明' },
    { id: 'p-alice', name: 'Alice' },
  ],
  cameras: ['α7R IVA', 'iPhone 15 Pro Max', 'iPhone 13', 'Pocket 4P', 'unknown'],
};
// a Wednesday
const now = new Date(2026, 11, 9, 15, 0);
const parse = (input: string) => parseQuery(input, vocabulary, now);

describe('parseQuery', () => {
  it('reads a place and what is in the photos (the design: «冰岛 航拍»)', () => {
    expect(parse('冰岛 航拍')).toEqual([
      { kind: 'place', text: '冰岛', name: '冰岛' },
      { kind: 'text', text: '航拍' },
    ]);
  });

  it('reads Chinese without spaces, dropping the words that say nothing', () => {
    expect(parse('去年在合肥市拍的日落照片')).toEqual([
      { kind: 'when', text: '去年', span: { from: '2025-01-01', to: '2025-12-31' } },
      { kind: 'place', text: '合肥市', name: '合肥' },
      { kind: 'text', text: '日落' },
    ]);
    expect(parse('小明的照片')).toEqual([{ kind: 'person', text: '小明', id: 'p-ming', name: '小明' }]);
  });

  it('accepts Traditional Chinese time, place and media expressions in the same query', () => {
    expect(parse('上週在合肥拍攝的原況照片與影片')).toEqual([
      { kind: 'when', text: '上週', span: { from: '2026-11-30', to: '2026-12-06' } },
      { kind: 'place', text: '合肥', name: '合肥' },
      { kind: 'type', text: '原況照片', type: 'live' },
      { kind: 'type', text: '影片', type: 'video' },
    ]);
    expect(parse('最近兩週的靜態照片')).toEqual([
      { kind: 'when', text: '最近兩週', span: { from: '2026-11-26', to: '2026-12-09' } },
      { kind: 'type', text: '靜態照片', type: 'photo' },
    ]);
  });

  it('reads years, months and the time just gone', () => {
    const spans = (input: string) => parse(input).flatMap((chip) => (chip.kind === 'when' ? [chip.span] : []));
    expect(spans('2019')).toEqual([{ from: '2019-01-01', to: '2019-12-31' }]);
    expect(spans('2019年')).toEqual([{ from: '2019-01-01', to: '2019-12-31' }]);
    expect(parse('2022 photos')).toEqual([
      { kind: 'when', text: '2022', span: { from: '2022-01-01', to: '2022-12-31' } },
    ]);
    expect(parse('2024 3 snow')).toEqual([
      { kind: 'when', text: '2024', span: { from: '2024-01-01', to: '2024-12-31' } },
      { kind: 'text', text: '3 snow' },
    ]);
    expect(spans('2024年2月')).toEqual([{ from: '2024-02-01', to: '2024-02-29' }]);
    expect(spans('2024-11')).toEqual([{ from: '2024-11-01', to: '2024-11-30' }]);
    // the latest such month
    expect(spans('3月')).toEqual([{ from: '2026-03-01', to: '2026-03-31' }]);
    expect(spans('十二月')).toEqual([{ from: '2026-12-01', to: '2026-12-31' }]);
    expect(spans('march')).toEqual([{ from: '2026-03-01', to: '2026-03-31' }]);
    expect(spans('Sep 2021')).toEqual([{ from: '2021-09-01', to: '2021-09-30' }]);
    expect(spans('昨天')).toEqual([{ from: '2026-12-08', to: '2026-12-08' }]);
    expect(spans('last week')).toEqual([{ from: '2026-11-30', to: '2026-12-06' }]);
    expect(spans('上个月')).toEqual([{ from: '2026-11-01', to: '2026-11-30' }]);
    expect(spans('最近7天')).toEqual([{ from: '2026-12-03', to: '2026-12-09' }]);
    expect(spans('最近三个月')).toEqual([{ from: '2026-09-11', to: '2026-12-09' }]);
  });

  it('reads cameras, a whole family by its first word, and kinds', () => {
    expect(parse('iphone 视频')).toEqual([
      { kind: 'camera', text: 'iphone', labels: ['iPhone 15 Pro Max', 'iPhone 13'] },
      { kind: 'type', text: '视频', type: 'video' },
    ]);
    expect(parse('Pocket 4P 实况照片')).toEqual([
      { kind: 'camera', text: 'Pocket 4P', labels: ['Pocket 4P'] },
      { kind: 'type', text: '实况照片', type: 'live' },
    ]);
  });

  it('keeps English words whole and reads the rest as what is in the photos', () => {
    expect(parse('photos of Alice in Paris at sunset')).toEqual([
      { kind: 'person', text: 'Alice', id: 'p-alice', name: 'Alice' },
      { kind: 'place', text: 'Paris', name: 'Paris' },
      { kind: 'text', text: 'sunset' },
    ]);
    // no place inside another word, no year inside a number
    expect(parse('Parisian 120190')).toEqual([{ kind: 'text', text: 'Parisian 120190' }]);
    expect(parse('maybe')).toEqual([{ kind: 'text', text: 'maybe' }]);
  });

  it('finds nothing in nothing', () => {
    expect(parse('')).toEqual([]);
    expect(parse('  的 照片 ')).toEqual([]);
  });
});

describe('conditionsOf', () => {
  it('gathers the chips into the set conditions', () => {
    const chips = parse('2019 2021 冰岛 合肥 小明 Alice 视频 实况 雪山');
    expect(conditionsOf(chips)).toEqual({
      when: [
        { from: '2019-01-01', to: '2019-12-31' },
        { from: '2021-01-01', to: '2021-12-31' },
      ],
      places: ['冰岛', '合肥'],
      people: ['p-ming', 'p-alice'],
      types: ['video', 'live'],
      text: '雪山',
      cameras: undefined,
    });
    expect(conditionsOf([])).toEqual({
      when: undefined,
      places: undefined,
      people: undefined,
      types: undefined,
      text: undefined,
      cameras: undefined,
    });
  });
});

describe('queryWithout', () => {
  it('takes one chip away, the rest read as before', () => {
    const chips = parse('去年在合肥拍的日落');
    const [, place] = chips;
    const rest = queryWithout(chips, place);
    expect(rest).toBe('去年 日落');
    expect(parse(rest).map(({ kind }) => kind)).toEqual(['when', 'text']);
  });
});
