import { CullService } from 'src/n5/cull/cull.service.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { ServiceMocks, newTestService } from 'test/utils.js';

describe(CullService.name, () => {
  let sut: CullService;
  let mocks: ServiceMocks;
  const key = `n5-cull:${authStub.admin.user.id}`;
  const [a, b, c] = [
    '00000000-0000-4000-8000-00000000000a',
    '00000000-0000-4000-8000-00000000000b',
    '00000000-0000-4000-8000-00000000000c',
  ];

  beforeEach(() => {
    ({ sut, mocks } = newTestService(CullService));
  });

  it('has no marks for an account that never culled', async () => {
    await expect(sut.get(authStub.admin)).resolves.toEqual({});
    expect(mocks.systemMetadata.get).toHaveBeenCalledWith(key);
  });

  it('gives only the marks asked about', async () => {
    mocks.systemMetadata.get.mockResolvedValue({ [a]: 'pick', [b]: 'reject' } as never);

    await expect(sut.get(authStub.admin, [b, c])).resolves.toEqual({ [b]: 'reject' });
  });

  it('marks photos, and takes a mark off', async () => {
    mocks.systemMetadata.get.mockResolvedValue({ [a]: 'pick', [b]: 'reject' } as never);

    await expect(sut.update(authStub.admin, { ids: [b, c], flag: 'pick' })).resolves.toEqual({ count: 2 });
    expect(mocks.systemMetadata.set).toHaveBeenCalledWith(key, { [a]: 'pick', [b]: 'pick', [c]: 'pick' });

    mocks.systemMetadata.get.mockResolvedValue({ [a]: 'pick' } as never);
    await sut.update(authStub.admin, { ids: [a], flag: null });
    expect(mocks.systemMetadata.set).toHaveBeenLastCalledWith(key, {});
  });
});
