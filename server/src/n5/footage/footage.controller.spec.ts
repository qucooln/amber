import request from 'supertest';
import { N5FootageController } from 'src/n5/footage/footage.controller.js';
import { N5FootageService } from 'src/n5/footage/footage.service.js';
import { factory } from 'test/small.factory.js';
import { ControllerContext, automock, controllerSetup } from 'test/utils.js';

describe(N5FootageController.name, () => {
  let ctx: ControllerContext;
  const logger = { setContext: () => {} };
  const service = automock(N5FootageService, {
    args: [...Array.from({ length: 8 }), logger] as never,
    strict: false,
  });
  const id = factory.uuid();

  beforeAll(async () => {
    ctx = await controllerSetup(N5FootageController, [{ provide: N5FootageService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  describe('GET /n5/spaces/:id/footage', () => {
    it('lists the footage of a space', async () => {
      service.list.mockResolvedValue([]);

      const { status, body } = await request(ctx.getHttpServer()).get(`/n5/spaces/${id}/footage`);

      expect(status).toBe(200);
      expect(body).toEqual([]);
      expect(service.list).toHaveBeenCalledWith(undefined, id);
    });

    it('needs a space id', async () => {
      const { status } = await request(ctx.getHttpServer()).get('/n5/spaces/nope/footage');

      expect(status).toBe(400);
      expect(service.list).not.toHaveBeenCalled();
    });
  });

  describe('POST /n5/footage/search', () => {
    it('searches with a trimmed query', async () => {
      service.search.mockResolvedValue({ assetIds: [] });

      const { status } = await request(ctx.getHttpServer())
        .post('/n5/footage/search')
        .send({ query: ' 海边 ', spaceId: id, limit: 12 });

      expect(status).toBe(200);
      expect(service.search).toHaveBeenCalledWith(undefined, { query: '海边', spaceId: id, limit: 12 });
    });

    it.each([
      ['an empty query', { query: '  ' }],
      ['no query', {}],
      ['a bad space id', { query: 'x', spaceId: 'nope' }],
      ['a limit over 500', { query: 'x', limit: 501 }],
    ])('rejects %s', async (_, body) => {
      const { status } = await request(ctx.getHttpServer()).post('/n5/footage/search').send(body);

      expect(status).toBe(400);
      expect(service.search).not.toHaveBeenCalled();
    });
  });

  describe('POST /n5/footage/assets', () => {
    it('returns the asked for footage', async () => {
      service.assets.mockResolvedValue([]);

      const { status } = await request(ctx.getHttpServer())
        .post('/n5/footage/assets')
        .send({ assetIds: [id] });

      expect(status).toBe(200);
      expect(service.assets).toHaveBeenCalledWith(undefined, { assetIds: [id] });
    });

    it.each([
      ['no ids', { assetIds: [] }],
      ['a bad id', { assetIds: ['nope'] }],
    ])('rejects %s', async (_, body) => {
      const { status } = await request(ctx.getHttpServer()).post('/n5/footage/assets').send(body);

      expect(status).toBe(400);
      expect(service.assets).not.toHaveBeenCalled();
    });
  });

  it('GET /n5/library/videos lists the videos of your own photo library', async () => {
    service.libraryVideos.mockResolvedValue([]);

    const { status, body } = await request(ctx.getHttpServer()).get('/n5/library/videos');

    expect(status).toBe(200);
    expect(body).toEqual([]);
    expect(service.libraryVideos).toHaveBeenCalled();
  });
});
