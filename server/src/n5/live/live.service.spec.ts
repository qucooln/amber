import { BadRequestException } from '@nestjs/common';
import { AssetType } from 'src/enum.js';
import { N5LiveFrameRepository } from 'src/n5/live/live-frame.repository.js';
import { N5LiveService } from 'src/n5/live/live.service.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { IAccessRepositoryMock, newAccessRepositoryMock } from 'test/repositories/access.repository.mock.js';

describe(N5LiveService.name, () => {
  let sut: N5LiveService;
  let access: IAccessRepositoryMock;
  let assets: { getById: ReturnType<typeof vi.fn> };
  let frames: { extract: ReturnType<typeof vi.fn> };
  const auth = authStub.user1;
  const jpeg = Buffer.from('jpeg');

  beforeEach(() => {
    access = newAccessRepositoryMock();
    access.asset.checkOwnerAccess.mockResolvedValue(new Set(['clip']));
    assets = {
      getById: vi
        .fn()
        .mockResolvedValue({ id: 'clip', type: AssetType.Video, originalPath: '/data/upload/x/live.MP4' }),
    };
    frames = { extract: vi.fn().mockResolvedValue(jpeg) };
    sut = new N5LiveService(
      access as unknown as AccessRepository,
      assets as unknown as AssetRepository,
      frames as unknown as N5LiveFrameRepository,
    );
  });

  it('takes the frame the camera marked as the photo out of your clip', async () => {
    await expect(sut.frame(auth, 'clip', 47)).resolves.toBe(jpeg);

    expect(frames.extract).toHaveBeenCalledWith('/data/upload/x/live.MP4', 47);
  });

  it('needs the right to download the original', async () => {
    access.asset.checkOwnerAccess.mockResolvedValue(new Set());

    await expect(sut.frame(auth, 'clip', 47)).rejects.toThrow(BadRequestException);
    expect(frames.extract).not.toHaveBeenCalled();
  });

  it('only takes frames from videos', async () => {
    assets.getById.mockResolvedValue({ id: 'clip', type: AssetType.Image, originalPath: '/data/upload/x/a.JPG' });

    await expect(sut.frame(auth, 'clip', 47)).rejects.toThrow(BadRequestException);
    expect(frames.extract).not.toHaveBeenCalled();
  });
});
