import request from 'supertest';
import { N5BadgesController } from 'src/n5/badges/badges.controller.js';
import { N5BadgesService } from 'src/n5/badges/badges.service.js';
import { factory } from 'test/small.factory.js';
import { ControllerContext, automock, controllerSetup } from 'test/utils.js';

describe(N5BadgesController.name, () => {
  let ctx: ControllerContext;
  const service = automock(N5BadgesService, { args: [undefined, undefined] as never, strict: false });
  const id = factory.uuid();

  beforeAll(async () => {
    ctx = await controllerSetup(N5BadgesController, [{ provide: N5BadgesService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  it('POST /n5/assets/badges gives the badges of the assets asked for', async () => {
    service.badges.mockResolvedValue({ [id]: { device: 'α7R IVA' } });

    const { status, body } = await request(ctx.getHttpServer())
      .post('/n5/assets/badges')
      .send({ assetIds: [id] });

    expect(status).toBe(200);
    expect(body).toEqual({ [id]: { device: 'α7R IVA' } });
    expect(service.badges).toHaveBeenCalledWith(undefined, { assetIds: [id] });
  });

  it.each([
    ['no assets', { assetIds: [] }],
    ['a bad id', { assetIds: ['nope'] }],
    ['too many at once', { assetIds: Array.from({ length: 1001 }, () => id) }],
  ])('rejects %s', async (_, body) => {
    const { status } = await request(ctx.getHttpServer()).post('/n5/assets/badges').send(body);

    expect(status).toBe(400);
    expect(service.badges).not.toHaveBeenCalled();
  });
});
