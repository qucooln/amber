import { Stats } from 'node:fs';
import { JobStatus } from 'src/enum.js';
import { N5OrganizeService } from 'src/n5/organize/organize.service.js';
import { LibraryService } from 'src/services/library.service.js';
import { factory } from 'test/small.factory.js';
import { makeStream, newTestService } from 'test/utils.js';

// n5: scans of a footage library and organizing never overlap; moved footage is linked back instead of imported again
describe('LibraryService and organizing footage', () => {
  describe('LibraryService scans', () => {
    const library = factory.library({ importPaths: ['/footage/video'] });
    let organize: {
      whileDiffing: ReturnType<typeof vi.fn>;
      whileScanning: ReturnType<typeof vi.fn>;
      claimMoved: ReturnType<typeof vi.fn>;
    };

    const setup = () => {
      const { sut, mocks } = newTestService(LibraryService);
      organize = {
        whileDiffing: vi.fn((_libraryId: string, work: () => Promise<unknown>) => work()),
        whileScanning: vi.fn((_libraryId: string, work: () => Promise<unknown>) => work()),
        claimMoved: vi.fn().mockResolvedValue(new Set(['/footage/video/精选/moved.MP4'])),
      };
      (sut as unknown as { n5Organize: N5OrganizeService }).n5Organize = organize as unknown as N5OrganizeService;
      mocks.storage.stat.mockResolvedValue({ size: 100, mtime: new Date(), ctime: new Date() } as Stats);
      mocks.library.get.mockResolvedValue(library);
      mocks.asset.createAll.mockResolvedValue(['new-asset']);
      return { sut, mocks };
    };

    it('imports new files while holding the scan lock, except footage that was only moved', async () => {
      const { sut, mocks } = setup();

      await expect(
        sut.handleSyncFiles({
          libraryId: library.id,
          paths: ['/footage/video/精选/moved.MP4', '/footage/video/精选/new.MP4'],
        }),
      ).resolves.toBe(JobStatus.Success);

      expect(organize.whileScanning).toHaveBeenCalledWith(library.id, expect.any(Function));
      expect(organize.claimMoved).toHaveBeenCalledWith(library.id, [
        '/footage/video/精选/moved.MP4',
        '/footage/video/精选/new.MP4',
      ]);
      expect(mocks.asset.createAll).toHaveBeenCalledWith([
        expect.objectContaining({ originalPath: '/footage/video/精选/new.MP4' }),
      ]);
    });

    it('holds the diff lock while comparing the library and the mounted folders', async () => {
      const { sut, mocks } = setup();
      mocks.storage.stat.mockResolvedValue({ isDirectory: () => true } as Stats);
      mocks.storage.checkFileExists.mockResolvedValue(true);
      mocks.asset.streamLibraryScan.mockReturnValue(makeStream([]));

      await expect(sut.handleQueueSyncFiles({ id: library.id })).resolves.toBe(JobStatus.Success);

      expect(organize.whileDiffing).toHaveBeenCalledWith(library.id, expect.any(Function));
      expect(mocks.asset.streamLibraryScan).toHaveBeenCalledWith(library.id);
      expect(mocks.storage.walkOrdered).toHaveBeenCalledWith(
        expect.objectContaining({ pathsToCrawl: ['/footage/video'] }),
      );
    });

    it('does not mark footage offline when the mount is unavailable', async () => {
      const { sut, mocks } = setup();
      mocks.storage.stat.mockRejectedValue(new Error('mount offline'));

      await expect(sut.handleQueueSyncFiles({ id: library.id })).resolves.toBe(JobStatus.Skipped);

      expect(mocks.asset.streamLibraryScan).not.toHaveBeenCalled();
      expect(mocks.asset.setOffline).not.toHaveBeenCalled();
      expect(mocks.library.update).not.toHaveBeenCalled();
    });
  });
});
