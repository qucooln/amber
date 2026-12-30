import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { MetadataRepository } from 'src/repositories/metadata.repository.js';

// n5: walking the per-frame metadata (-ee) of a multi-GB DJI clip times out, and the capture time then falls back to
// the file date (the end of the recording); footage is read from the file header only
describe('MetadataRepository.readTags (n5 footage)', () => {
  let sut: MetadataRepository;
  let read: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    sut = new MetadataRepository({ setContext: vi.fn(), warn: vi.fn() } as unknown as LoggingRepository);
    read = vi.spyOn((sut as unknown as { exiftool: { read: () => Promise<unknown> } }).exiftool, 'read');
    read.mockResolvedValue({});
  });

  afterEach(() => sut.teardown());

  it('still walks the embedded metadata of ordinary videos', async () => {
    await sut.readTags('/data/library/admin/VIDEO/2015/2015-10/IMG_0001.MOV');

    expect(read).toHaveBeenCalledWith('/data/library/admin/VIDEO/2015/2015-10/IMG_0001.MOV', { readArgs: ['-ee'] });
  });

  it('reads footage videos from the file header only', async () => {
    await sut.readTags('/footage/video/青岚&白屿_201510/source/pocket/DJI_20151017112028_0152_D.MP4');

    expect(read).toHaveBeenCalledWith(
      '/footage/video/青岚&白屿_201510/source/pocket/DJI_20151017112028_0152_D.MP4',
      undefined,
    );
  });

  it('reads photos as before', async () => {
    await sut.readTags('/data/library/admin/IMAGE/2015/2015-10/IMG_0001.HEIC');

    expect(read).toHaveBeenCalledWith('/data/library/admin/IMAGE/2015/2015-10/IMG_0001.HEIC', undefined);
  });
});
