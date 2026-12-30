import request from 'supertest';
import { N5SpaceController } from 'src/n5/space.controller.js';
import { N5SpaceService } from 'src/n5/space.service.js';
import { factory } from 'test/small.factory.js';
import { ControllerContext, automock, controllerSetup } from 'test/utils.js';

describe(N5SpaceController.name, () => {
  let ctx: ControllerContext;
  const logger = { setContext: () => {} };
  const service = automock(N5SpaceService, { args: [undefined, undefined, undefined, logger] as never, strict: false });

  beforeAll(async () => {
    ctx = await controllerSetup(N5SpaceController, [{ provide: N5SpaceService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  it('GET /n5/spaces lists your spaces', async () => {
    service.listForUser.mockResolvedValue([]);

    const { status, body } = await request(ctx.getHttpServer()).get('/n5/spaces');

    expect(status).toBe(200);
    expect(body).toEqual([]);
  });

  describe('POST /admin/n5/spaces', () => {
    it('requires at least one folder', async () => {
      const { status } = await request(ctx.getHttpServer())
        .post('/admin/n5/spaces')
        .send({ name: '素材', folders: [] });

      expect(status).toBe(400);
      expect(service.create).not.toHaveBeenCalled();
    });

    it('requires a name', async () => {
      const { status } = await request(ctx.getHttpServer())
        .post('/admin/n5/spaces')
        .send({ name: ' ', folders: [{ path: '/footage/video' }] });

      expect(status).toBe(400);
      expect(service.create).not.toHaveBeenCalled();
    });

    it('creates a space', async () => {
      const { status } = await request(ctx.getHttpServer())
        .post('/admin/n5/spaces')
        .send({ name: '素材', folders: [{ path: '/footage/video' }] });

      expect(status).toBe(201);
      expect(service.create).toHaveBeenCalledWith(undefined, { name: '素材', folders: [{ path: '/footage/video' }] });
    });
  });

  describe('POST /n5/spaces/:id/scan', () => {
    it('requires a uuid', async () => {
      const { status } = await request(ctx.getHttpServer()).post('/n5/spaces/nope/scan');

      expect(status).toBe(400);
      expect(service.scan).not.toHaveBeenCalled();
    });

    it('queues a scan', async () => {
      const id = factory.uuid();

      const { status } = await request(ctx.getHttpServer()).post(`/n5/spaces/${id}/scan`);

      expect(status).toBe(204);
      expect(service.scan).toHaveBeenCalledWith(undefined, id);
    });
  });
});
