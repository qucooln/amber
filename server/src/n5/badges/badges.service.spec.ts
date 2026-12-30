import { AssetType } from 'src/enum.js';
import { N5BadgesRepository } from 'src/n5/badges/badges.repository.js';
import { N5BadgesService } from 'src/n5/badges/badges.service.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { IAccessRepositoryMock, newAccessRepositoryMock } from 'test/repositories/access.repository.mock.js';

const row = (overrides: Record<string, unknown>) => ({
  id: 'a',
  type: AssetType.Image,
  originalFileName: 'DSC00001.JPG',
  make: 'SONY',
  model: 'ILCE-7RM4A',
  width: 9504,
  height: 6336,
  fps: null,
  colorTransfer: null,
  dvProfile: null,
  profile: null,
  camera: null,
  ...overrides,
});

describe(N5BadgesService.name, () => {
  let sut: N5BadgesService;
  let access: IAccessRepositoryMock;
  let badges: { read: ReturnType<typeof vi.fn> };
  const auth = authStub.user1;

  beforeEach(() => {
    access = newAccessRepositoryMock();
    badges = { read: vi.fn().mockResolvedValue([]) };
    sut = new N5BadgesService(access as unknown as AccessRepository, badges as unknown as N5BadgesRepository);
  });

  it('names the camera of each photo you can see', async () => {
    access.asset.checkOwnerAccess.mockResolvedValue(new Set(['a', 'b']));
    badges.read.mockResolvedValue([row({ id: 'a' }), row({ id: 'b', make: 'FUJIFILM', model: 'X-T50' })]);

    await expect(sut.badges(auth, { assetIds: ['a', 'b', 'not-yours'] })).resolves.toEqual({
      a: { device: 'α7R IVA' },
      b: { device: 'X-T50' },
    });
    expect(badges.read).toHaveBeenCalledWith(['a', 'b']);
  });

  it('says when a photo is RAW', async () => {
    access.asset.checkOwnerAccess.mockResolvedValue(new Set(['a']));
    badges.read.mockResolvedValue([row({ originalFileName: 'DSCF0001.RAF', make: 'FUJIFILM', model: 'X-T50' })]);

    await expect(sut.badges(auth, { assetIds: ['a'] })).resolves.toEqual({ a: { device: 'X-T50', raw: true } });
  });

  it.each([
    ['Dolby Vision on HLG (iPhone HDR)', 18, 8, 'dolby-vision'],
    ['HLG', 18, null, 'hlg'],
    ['HDR10', 16, null, 'hdr10'],
    ['SDR', 1, null, null],
  ])('gives a video its size, frame rate and %s', async (_, colorTransfer, dvProfile, color) => {
    access.asset.checkOwnerAccess.mockResolvedValue(new Set(['v']));
    badges.read.mockResolvedValue([
      row({
        id: 'v',
        type: AssetType.Video,
        originalFileName: 'IMG_0001.MOV',
        make: null,
        model: 'Apple iPhone 15 Pro Max 24mm',
        width: 2160,
        height: 3840,
        fps: 59.94,
        colorTransfer,
        dvProfile,
      }),
    ]);

    await expect(sut.badges(auth, { assetIds: ['v'] })).resolves.toEqual({
      v: { device: 'iPhone 15PM', video: { width: 2160, height: 3840, fps: 59.94, color } },
    });
  });

  it('names log footage by its color mode, which its standard color tags do not tell', async () => {
    access.asset.checkOwnerAccess.mockResolvedValue(new Set(['v']));
    badges.read.mockResolvedValue([
      row({
        id: 'v',
        type: AssetType.Video,
        originalFileName: 'DJI_20151018103000_0042_D.MP4',
        make: 'DJI',
        model: 'Osmo Pocket 4P',
        width: 3840,
        height: 2160,
        fps: 59.94,
        colorTransfer: 1,
        profile: 'dji-dlog',
      }),
    ]);

    const { v } = await sut.badges(auth, { assetIds: ['v'] });

    expect(v.video?.color).toBe('dlog');
  });

  it('names a DJI clip by the camera in its own tags, and a Mimo export just DJI', async () => {
    access.asset.checkOwnerAccess.mockResolvedValue(new Set(['pocket', 'mavic', 'mimo', 'wechat']));
    const clip = { type: AssetType.Video, make: null, model: null, width: 3840, height: 2160, fps: 59.94 };
    badges.read.mockResolvedValue([
      row({
        ...clip,
        id: 'pocket',
        originalFileName: 'DJI_20151107121559_0001_D.MP4',
        camera: 'Pocket 4P',
        profile: 'dji-dlog',
      }),
      row({ ...clip, id: 'mavic', originalFileName: 'DJI_0001.MP4', camera: 'DJIMavic 3Pro' }),
      row({ ...clip, id: 'mimo', originalFileName: 'DJI_20121027_183152_246_video.mp4', width: 1920, height: 1080 }),
      row({ ...clip, id: 'wechat', originalFileName: 'wx_camera_1700000000000.mp4' }),
    ]);

    const result = await sut.badges(auth, { assetIds: ['pocket', 'mavic', 'mimo', 'wechat'] });

    expect(result.pocket).toEqual({
      device: 'Pocket 4P',
      video: { width: 3840, height: 2160, fps: 59.94, color: 'dlog' },
    });
    expect(result.mavic.device).toBe('Mavic 3Pro');
    expect(result.mimo.device).toBe('DJI');
    expect(result.wechat).toBeUndefined();
  });

  it('leaves out what has no camera, like screenshots and screen recordings', async () => {
    access.asset.checkOwnerAccess.mockResolvedValue(new Set(['s', 'r']));
    badges.read.mockResolvedValue([
      row({ id: 's', make: null, model: null }),
      row({ id: 'r', type: AssetType.Video, make: null, model: 'ReplayKitRecording' }),
    ]);

    await expect(sut.badges(auth, { assetIds: ['s', 'r'] })).resolves.toEqual({});
  });

  it('reads nothing when you can see none of them', async () => {
    access.asset.checkOwnerAccess.mockResolvedValue(new Set());

    await expect(sut.badges(auth, { assetIds: ['x'] })).resolves.toEqual({});
    expect(badges.read).not.toHaveBeenCalled();
  });
});
