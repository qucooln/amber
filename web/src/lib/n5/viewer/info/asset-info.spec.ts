import { copiesLine, type AssetCopies } from './asset-info.ts';

const zh: Record<string, string> = {
  n5_info_original: '盘 {disk} 原片',
  n5_info_original_nas: 'NAS 原片',
  n5_info_backup: '盘 {disk} 备份',
  n5_info_backup_other: '备份',
  n5_info_backup_offsite: '异地备份',
  n5_info_copy_one: '1 份',
  n5_info_copy_many: '{count} 份',
  n5_info_check_ok: '校验一致',
  n5_info_check_bad: '校验不一致',
  n5_info_check_missing: '原片不在',
  n5_info_backup_tonight: '盘 {disk} 今晚 {time} 备份',
  n5_info_backup_on: '盘 {disk} {date} 备份',
  n5_info_backup_stale: '备份没跟上：上次 {date}',
  n5_info_from_icloud: '来自 iCloud',
  n5_info_no_offsite: '没有异地备份',
};
const t = (key: string, values: Record<string, string | number> = {}) =>
  zh[key].replaceAll(/\{(\w+)\}/g, (_, name: string) => String(values[name]));

const now = new Date(2026, 11, 10, 21, 0);
const backedUp = {
  disk: 2,
  offsite: false,
  done: true,
  last: new Date(2026, 11, 10, 3, 0).toISOString(),
  next: null,
  stale: false,
};
const copies = (patch: Partial<AssetCopies> = {}): AssetCopies => ({
  disk: 1,
  sha1: 'ab',
  check: 'ok',
  backups: [backedUp],
  source: 'icloud',
  ...patch,
});

describe('copiesLine', () => {
  it('counts the original and its backups, as the design writes them', () => {
    expect(copiesLine(copies(), t, 'zh-CN', now)).toEqual({
      tone: 'good',
      main: '盘 1 原片 + 盘 2 备份 · 2 份 · 校验一致',
      notes: ['来自 iCloud', '没有异地备份'],
    });
  });

  it('a photo added since the last backup: one copy, until tonight', () => {
    const waiting = { ...backedUp, done: false, next: new Date(2026, 11, 11, 3, 0).toISOString() };
    expect(copiesLine(copies({ backups: [waiting], source: null }), t, 'zh-CN', now)).toEqual({
      tone: 'wait',
      main: '盘 1 原片 · 1 份 · 校验一致',
      notes: ['盘 2 今晚 3:00 备份', '没有异地备份'],
    });
  });

  it('says when the original changed or is gone, and when the backups fell behind', () => {
    expect(copiesLine(copies({ check: 'mismatch' }), t, 'zh-CN', now).tone).toBe('bad');
    expect(copiesLine(copies({ check: 'missing' }), t, 'zh-CN', now)).toMatchObject({
      tone: 'bad',
      main: '原片不在 · 盘 2 备份 · 1 份',
    });
    const behind = copiesLine(copies({ backups: [{ ...backedUp, stale: true }] }), t, 'zh-CN', now);
    expect(behind.tone).toBe('wait');
    expect(behind.notes[0]).toMatch(/^备份没跟上：上次 12月10日/);
  });

  it('without word from the NAS: no count, no promise', () => {
    expect(copiesLine(copies({ backups: null, disk: null, check: null }), t, 'zh-CN', now)).toEqual({
      tone: 'unknown',
      main: 'NAS 原片',
      notes: ['来自 iCloud'],
    });
  });
});
