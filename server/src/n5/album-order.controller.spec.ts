import request from 'supertest';
import { AlbumOrderController } from 'src/n5/album-order.controller.js';
import { AlbumOrderService } from 'src/n5/album-order.service.js';
import { ControllerContext, controllerSetup, mockBaseService } from 'test/utils.js';

describe(AlbumOrderController.name, () => {
  let ctx: ControllerContext;
  const service = mockBaseService(AlbumOrderService);

  beforeAll(async () => {
    ctx = await controllerSetup(AlbumOrderController, [{ provide: AlbumOrderService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  it('GET /n5/album-order returns the order', async () => {
    service.get.mockResolvedValue({ order: { '': ['album:a1'] } });

    const { status, body } = await request(ctx.getHttpServer()).get('/n5/album-order');

    expect(status).toBe(200);
    expect(body).toEqual({ order: { '': ['album:a1'] } });
  });

  it('PUT /n5/album-order requires an order object', async () => {
    const { status } = await request(ctx.getHttpServer()).put('/n5/album-order').send({ order: 'x' });

    expect(status).toBe(400);
    expect(service.set).not.toHaveBeenCalled();
  });

  it('PUT /n5/album-order saves the order', async () => {
    service.set.mockResolvedValue({ order: { '': ['album:a1'] } });

    const { status } = await request(ctx.getHttpServer())
      .put('/n5/album-order')
      .send({ order: { '': ['album:a1'] } });

    expect(status).toBe(200);
    expect(service.set).toHaveBeenCalledWith(undefined, { order: { '': ['album:a1'] } });
  });
});
