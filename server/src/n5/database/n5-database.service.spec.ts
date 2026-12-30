import { Migrator } from 'kysely/migration';
import { N5DatabaseService } from 'src/n5/database/n5-database.service.js';
import { ConfigRepository } from 'src/repositories/config.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { automock } from 'test/utils.js';

describe(N5DatabaseService.name, () => {
  const migrateToLatest = vi.fn();
  let skipMigrations: boolean;
  let sut: N5DatabaseService;

  beforeEach(() => {
    migrateToLatest.mockReset().mockResolvedValue({ results: [] });
    skipMigrations = false;
    const config = { getEnv: () => ({ database: { skipMigrations } }) } as unknown as ConfigRepository;
    // eslint-disable-next-line no-sparse-arrays
    const logger = automock(LoggingRepository, { args: [, { getEnv: () => ({}) }], strict: false });
    sut = new N5DatabaseService({} as never, config, logger);
    vi.spyOn(sut as never as { createMigrator: () => Migrator }, 'createMigrator').mockReturnValue({
      migrateToLatest,
    } as unknown as Migrator);
  });

  it('runs its migrations on bootstrap', async () => {
    await sut.onBootstrap();

    expect(migrateToLatest).toHaveBeenCalledOnce();
  });

  it('fails the bootstrap when a migration fails', async () => {
    migrateToLatest.mockResolvedValue({ error: new Error('boom'), results: [] });

    await expect(sut.onBootstrap()).rejects.toThrow('boom');
  });

  it('skips its migrations when database migrations are disabled', async () => {
    skipMigrations = true;

    await sut.onBootstrap();

    expect(migrateToLatest).not.toHaveBeenCalled();
  });
});
