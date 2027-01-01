import { n5Migrations } from 'src/n5/database/migrations.js';

describe('n5 migrations', () => {
  it('run in name order and can be rolled back', () => {
    const names = Object.keys(n5Migrations);

    expect(names).toEqual([
      '0001-footage-space',
      '0002-footage-color',
      '0003-collections',
      '0004-footage-organize',
      '0005-import-records',
      '0006-projects',
      '0007-owner-color',
      '0008-migration-map',
      '0009-move-companions-array',
      '0010-viewer-accounts',
      '0011-viewer-filters',
    ]);
    expect(names.toSorted()).toEqual(names);
    for (const migration of Object.values(n5Migrations)) {
      expect(migration.down).toBeTypeOf('function');
    }
  });
});
