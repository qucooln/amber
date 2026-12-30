import { BadRequestException } from '@nestjs/common';
import { AlbumOrderService } from 'src/n5/album-order.service.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { ServiceMocks, newTestService } from 'test/utils.js';

describe(AlbumOrderService.name, () => {
  let sut: AlbumOrderService;
  let mocks: ServiceMocks;

  beforeEach(() => {
    ({ sut, mocks } = newTestService(AlbumOrderService));
  });

  it('returns an empty order for a user who never sorted', async () => {
    await expect(sut.get(authStub.admin)).resolves.toEqual({ order: {} });
    expect(mocks.systemMetadata.get).toHaveBeenCalledWith(`n5-album-order:${authStub.admin.user.id}`);
  });

  it('stores the order per user', async () => {
    const order = { '': ['folder:Traveling', 'album:a1'], Traveling: ['album:a2'] };

    await expect(sut.set(authStub.admin, { order })).resolves.toEqual({ order });

    expect(mocks.systemMetadata.set).toHaveBeenCalledWith(`n5-album-order:${authStub.admin.user.id}`, { order });
  });

  it('returns the stored order', async () => {
    mocks.systemMetadata.get.mockResolvedValue({ order: { '': ['album:a1'] } } as never);

    await expect(sut.get(authStub.admin)).resolves.toEqual({ order: { '': ['album:a1'] } });
  });

  it.each([
    { order: { '': 'album:a1' } },
    { order: { '': [1] } },
    { order: { '': ['x'.repeat(1001)] } },
    { order: Object.fromEntries(Array.from({ length: 2001 }, (_, i) => [`f${i}`, []])) },
  ])('rejects malformed orders', async ({ order }) => {
    await expect(sut.set(authStub.admin, { order: order as never })).rejects.toBeInstanceOf(BadRequestException);
    expect(mocks.systemMetadata.set).not.toHaveBeenCalled();
  });
});
