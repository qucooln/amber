import { JobName, JobStatus } from 'src/enum.js';
import { VersionService } from 'src/services/version.service.js';
import { factory } from 'test/small.factory.js';
import { ServiceMocks, newTestService } from 'test/utils.js';

vitest.mock('node:fs', () => ({ readFileSync: () => JSON.stringify({ version: 'v3.0.0' }) }));

describe(VersionService.name, () => {
  let sut: VersionService;
  let mocks: ServiceMocks;

  beforeEach(() => {
    ({ sut, mocks } = newTestService(VersionService));
    mocks.cron.create.mockResolvedValue();
    mocks.cron.update.mockResolvedValue();
  });

  it('should work', () => {
    expect(sut).toBeDefined();
  });

  describe('onBootstrap', () => {
    it('should record a new version', async () => {
      mocks.versionHistory.getAll.mockResolvedValue([]);
      mocks.versionHistory.getLatest.mockResolvedValue(void 0);
      mocks.versionHistory.create.mockResolvedValue(factory.versionHistory());

      await expect(sut.onBootstrap()).resolves.toBeUndefined();

      expect(mocks.versionHistory.create).toHaveBeenCalledWith({ version: expect.any(String) });
    });

    it('should skip a duplicate version', async () => {
      mocks.versionHistory.getLatest.mockResolvedValue({
        id: 'version-1',
        createdAt: new Date(),
        version: '3.0.0',
      });
      await expect(sut.onBootstrap()).resolves.toBeUndefined();
      expect(mocks.versionHistory.create).not.toHaveBeenCalled();
    });

    it('records upgrades without scheduling an upstream check', async () => {
      mocks.database.tryLock.mockResolvedValue(true);
      mocks.versionHistory.getLatest.mockResolvedValue(factory.versionHistory());
      mocks.versionHistory.create.mockResolvedValue(factory.versionHistory());
      await sut.onBootstrap();
      expect(mocks.cron.create).not.toHaveBeenCalled();
      expect(mocks.job.queue).toHaveBeenCalledExactlyOnceWith({ name: JobName.MemoryGenerate });
    });
  });

  describe('getVersion', () => {
    it('should respond the server version', () => {
      const version = sut.getVersion();
      expect(version).toEqual({
        major: 3,
        minor: 0,
        patch: 0,
        prerelease: null,
        featureLevel: expect.any(Number),
      });
      expect(Number.isSafeInteger(version.featureLevel)).toBe(true);
    });
  });

  describe('getVersionHistory', () => {
    it('should respond the server version history', async () => {
      const upgrade = { id: 'upgrade-1', createdAt: new Date(), version: '1.0.0' };
      mocks.versionHistory.getAll.mockResolvedValue([upgrade]);
      await expect(sut.getVersionHistory()).resolves.toEqual([upgrade]);
    });
  });

  it('discards queued checks from earlier installations even in production', async () => {
    mocks.config.isProduction.mockReturnValue(true);
    mocks.systemMetadata.get.mockResolvedValue({ newVersionCheck: { enabled: true } });
    const request = vitest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network request'));
    try {
      await expect(sut.handleVersionCheck()).resolves.toBe(JobStatus.Skipped);
      expect(request).not.toHaveBeenCalled();
      expect(mocks.systemMetadata.set).not.toHaveBeenCalled();
      expect(mocks.websocket.clientBroadcast).not.toHaveBeenCalled();
    } finally {
      request.mockRestore();
    }
  });

  it('only sends the compatibility version when a client reconnects', () => {
    mocks.systemMetadata.get.mockResolvedValue({ checkedAt: '2024-01-01', releaseVersion: 'v99.0.0' });
    sut.onWebsocketConnection({ userId: '42' });
    expect(mocks.websocket.clientSend).toHaveBeenCalledExactlyOnceWith('on_server_version', '42', sut.getVersion());
    expect(mocks.systemMetadata.get).not.toHaveBeenCalled();
  });
});
