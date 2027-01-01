import { PostgresQueryCompiler, createQueryId } from 'kysely';
import { ViewerFilter, emptyFilter, matchesFilter, viewerFilterSchema } from 'src/n5/viewer/viewer-filter.js';

function compile(filter: ViewerFilter) {
  return new PostgresQueryCompiler().compileQuery(matchesFilter(filter).toOperationNode(), createQueryId());
}

describe('viewer visibility filters', () => {
  it('starts with no additional grants and disallows an empty block list', () => {
    expect(viewerFilterSchema.parse(emptyFilter)).toEqual(emptyFilter);
    expect(compile(emptyFilter).sql).toBe('false');
    expect(viewerFilterSchema.safeParse({ ...emptyFilter, mode: 'deny' }).success).toBe(false);
  });

  it.each([
    { field: 'unknown', value: 'iphone' },
    { field: 'kind', value: 'unknown' },
    { field: 'city', value: ' '.repeat(4) },
    { field: 'lens', value: 'a'.repeat(121) },
    { field: 'model', value: 'bad\0value' },
    { field: 'rating', value: '0' },
    { field: 'rating', value: '6' },
    { field: 'rating', value: 5 },
    { field: 'from', value: '0000-01-01' },
    { field: 'to', value: '2025-02-29' },
    { field: 'filename', value: 'a', extra: true },
  ])('rejects malformed rules ($field)', (rule) => {
    expect(viewerFilterSchema.safeParse({ ...emptyFilter, rules: [rule] }).success).toBe(false);
  });

  it('bounds the rule count and rejects unknown policy switches', () => {
    const rules = Array.from({ length: 20 }, (_, i) => ({ field: 'city', value: String(i) }));
    expect(viewerFilterSchema.safeParse({ ...emptyFilter, rules }).success).toBe(true);
    expect(viewerFilterSchema.safeParse({ ...emptyFilter, rules: [...rules, rules[0]] }).success).toBe(false);
    expect(viewerFilterSchema.safeParse({ ...emptyFilter, rules, match: 'other' }).success).toBe(false);
    expect(viewerFilterSchema.safeParse({ ...emptyFilter, rules, mode: 'other' }).success).toBe(false);
    expect(viewerFilterSchema.safeParse({ ...emptyFilter, rules, extra: true }).success).toBe(false);
  });

  it('checks either source of iPhone or screenshot metadata, scoped to owned active albums', () => {
    const filter = viewerFilterSchema.parse({
      mode: 'deny',
      match: 'any',
      rules: [
        { field: 'kind', value: 'iphone' },
        { field: 'kind', value: 'screenshot' },
      ],
    });
    const compiled = compile(filter);
    expect(compiled.sql).toContain('e.model');
    expect(compiled.sql).toContain('e."lensModel"');
    expect(compiled.sql).toContain("OR (a.type = 'IMAGE'");
    expect(compiled.sql).toContain('su."userId" = a."ownerId"');
    expect(compiled.sql).toContain("su.role = 'owner'");
    expect(compiled.sql).toContain('sb."deletedAt" IS NULL');
    expect(compile({ ...filter, mode: 'allow' }).sql).toEqual(compiled.sql);
  });

  it('treats text as a literal case-insensitive substring and binds it as data', () => {
    const literal = "100%_A'\\";
    const filter = viewerFilterSchema.parse({
      ...emptyFilter,
      rules: ['make', 'model', 'lens', 'city', 'country', 'filename'].map((field) => ({
        field,
        value: ` ${literal} `,
      })),
    });
    const compiled = compile(filter);
    expect(compiled.parameters).toEqual(Array.from({ length: 6 }, () => literal));
    expect(compiled.sql).not.toContain(literal);
    expect(compiled.sql).toContain('strpos(lower(a."originalFileName")');
    expect(compiled.sql).toContain(' OR ');
    expect(compiled.sql).toMatch(/^coalesce\(.*false\)$/);
  });

  it('combines calendar dates inclusively with a minimum star rating', () => {
    const compiled = compile({
      mode: 'allow',
      match: 'all',
      rules: [
        { field: 'from', value: '2024-02-29' },
        { field: 'to', value: '2024-02-29' },
        { field: 'rating', value: '4' },
      ],
    });
    expect(compiled.parameters).toEqual(['2024-02-29', '2024-02-29', 4]);
    expect(compiled.sql).toContain("AT TIME ZONE 'UTC')::date >= $1::date AND");
    expect(compiled.sql).toContain('<= $2::date AND e.rating >= $3::int');
  });
});
