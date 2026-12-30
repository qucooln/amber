import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { Migrator } from 'kysely/migration';
import { InjectKysely } from 'nestjs-kysely';
import { OnEvent } from 'src/decorators.js';
import { BootstrapEventPriority } from 'src/enum.js';
import { N5_SCHEMA, n5Migrations } from 'src/n5/database/migrations.js';
import { ConfigRepository } from 'src/repositories/config.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { DB } from 'src/schema/index.js';

// n5: runs our own migrations right after upstream's (see migrations.ts for why they are kept apart)
@Injectable()
export class N5DatabaseService {
  constructor(
    @InjectKysely() private db: Kysely<DB>,
    private configRepository: ConfigRepository,
    private logger: LoggingRepository,
  ) {
    this.logger.setContext(N5DatabaseService.name);
  }

  @OnEvent({ name: 'AppBootstrap', priority: BootstrapEventPriority.DatabaseService + 1 })
  async onBootstrap() {
    if (this.configRepository.getEnv().database.skipMigrations) {
      this.logger.log('Skipping n5 migrations');
      return;
    }

    const { error, results } = await this.createMigrator().migrateToLatest();
    for (const result of results ?? []) {
      this.logger.log(`n5 migration ${result.migrationName}: ${result.status}`);
    }
    if (error) {
      throw error;
    }
  }

  protected createMigrator() {
    return new Migrator({
      db: this.db,
      provider: { getMigrations: () => Promise.resolve(n5Migrations) },
      migrationTableSchema: N5_SCHEMA,
      migrationTableName: 'kysely_migrations',
      migrationLockTableName: 'kysely_migrations_lock',
    });
  }
}
