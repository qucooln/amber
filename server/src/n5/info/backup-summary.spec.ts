import { backupSummary, type BackupStatus } from 'src/n5/info/copies.js';

const status = (plans: Partial<BackupStatus['plans'][number]>[]): BackupStatus => ({
  at: '2026-12-11T04:00:00.000Z',
  disks: { '/storage/main': 1, '/storage/archive': 2 },
  immich: [{ container: '/data', host: '/storage/main/photos/immich' }],
  plans: plans.map((plan, i) => ({
    id: `p${i}`,
    paths: ['/storage/main/photos'],
    repo: `/storage/archive/restic-${i}`,
    offsite: false,
    disk: 2,
    cron: '0 3 * * *',
    last: '2026-12-10T19:12:00.000Z',
    error: null,
    ...plan,
  })),
});
const now = new Date('2026-12-11T04:00:00.000Z');

describe('backupSummary', () => {
  it('sums up the backups of the photo library: the last one, how many, how many off site', () => {
    expect(
      backupSummary(
        status([{}, { offsite: true, last: '2026-12-10T18:00:00.000Z' }, { paths: ['/storage/main/video'] }]),
        now,
      ),
    ).toEqual({ last: '2026-12-10T19:12:00.000Z', copies: 2, offsite: 1, stale: false });
  });

  it('is stale when a plan has not succeeded for more than a day and a bit', () => {
    expect(backupSummary(status([{ last: '2026-12-09T19:00:00.000Z' }]), now)).toMatchObject({ stale: true });
  });

  it('says there is none when no plan backs up the library, and nothing when the NAS wrote nothing down', () => {
    expect(backupSummary(status([{ paths: ['/storage/main/video'] }]), now)).toEqual({
      last: null,
      copies: 0,
      offsite: 0,
      stale: true,
    });
    expect(backupSummary(null, now)).toBeNull();
  });
});
