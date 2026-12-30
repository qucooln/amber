import { BadRequestException } from '@nestjs/common';
import { DEFAULT_USER_SETTINGS, UserSettingsService } from 'src/n5/settings/settings.service.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { ServiceMocks, newTestService } from 'test/utils.js';

describe(UserSettingsService.name, () => {
  let sut: UserSettingsService;
  let mocks: ServiceMocks;
  const key = `n5-settings:${authStub.admin.user.id}`;

  beforeEach(() => {
    ({ sut, mocks } = newTestService(UserSettingsService));
  });

  it('gives the defaults to a user who never changed anything: dark, dark amber, favorites pinned', async () => {
    await expect(sut.get(authStub.admin)).resolves.toEqual(DEFAULT_USER_SETTINGS);
    expect(DEFAULT_USER_SETTINGS).toEqual({
      mode: 'dark',
      accent: [212, 150, 63],
      pinned: [{ type: 'favorites', id: 'favorites' }],
      lensPhotos: false,
    });
    expect(mocks.systemMetadata.get).toHaveBeenCalledWith(key);
  });

  it('fills in what was never stored', async () => {
    mocks.systemMetadata.get.mockResolvedValue({ mode: 'light' } as never);

    await expect(sut.get(authStub.admin)).resolves.toEqual({ ...DEFAULT_USER_SETTINGS, mode: 'light' });
  });

  it('updates only what is sent, per user', async () => {
    mocks.systemMetadata.get.mockResolvedValue({ mode: 'light' } as never);

    const saved = await sut.update(authStub.admin, { accent: [61, 139, 255] });

    expect(saved).toEqual({ ...DEFAULT_USER_SETTINGS, mode: 'light', accent: [61, 139, 255] });
    expect(mocks.systemMetadata.set).toHaveBeenCalledWith(key, saved);
  });

  it('turns the new photos page on and off (off until asked for)', async () => {
    const saved = await sut.update(authStub.admin, { lensPhotos: true });

    expect(saved).toEqual({ ...DEFAULT_USER_SETTINGS, lensPhotos: true });
    expect(mocks.systemMetadata.set).toHaveBeenCalledWith(key, saved);
  });

  it.each([
    { lensPhotos: 'yes' },
    { mode: 'sepia' },
    { accent: [300, 0, 0] },
    { accent: [1, 2] },
    { pinned: [{ type: 'person', id: 'p1' }] },
    { pinned: Array.from({ length: 101 }, (_, i) => ({ type: 'album', id: `a${i}` })) },
  ])('rejects malformed settings %j', async (settings) => {
    await expect(sut.update(authStub.admin, settings as never)).rejects.toBeInstanceOf(BadRequestException);
    expect(mocks.systemMetadata.set).not.toHaveBeenCalled();
  });
});
