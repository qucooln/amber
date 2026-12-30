import request from 'supertest';
import { N5CollectionController } from 'src/n5/collection/collection.controller.js';
import { N5CollectionService } from 'src/n5/collection/collection.service.js';
import { factory } from 'test/small.factory.js';
import { ControllerContext, automock, controllerSetup } from 'test/utils.js';

describe(N5CollectionController.name, () => {
  let ctx: ControllerContext;
  const service = automock(N5CollectionService, { args: [undefined, undefined, undefined] as never, strict: false });
  const id = factory.uuid();
  const assetId = factory.uuid();

  beforeAll(async () => {
    ctx = await controllerSetup(N5CollectionController, [{ provide: N5CollectionService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  it('GET /n5/collections lists your collections', async () => {
    service.list.mockResolvedValue([]);

    const { status, body } = await request(ctx.getHttpServer()).get('/n5/collections');

    expect(status).toBe(200);
    expect(body).toEqual([]);
  });

  describe('POST /n5/collections', () => {
    it('creates a collection with a trimmed name', async () => {
      service.create.mockResolvedValue({ id } as never);

      const { status } = await request(ctx.getHttpServer()).post('/n5/collections').send({ name: '  海边航拍 ' });

      expect(status).toBe(201);
      expect(service.create).toHaveBeenCalledWith(undefined, { name: '海边航拍' });
    });

    it.each([
      ['an empty name', { name: ' '.repeat(3) }],
      ['no name', {}],
    ])('rejects %s', async (_, body) => {
      const { status } = await request(ctx.getHttpServer()).post('/n5/collections').send(body);

      expect(status).toBe(400);
      expect(service.create).not.toHaveBeenCalled();
    });
  });

  it('GET /n5/collections/:id needs a collection id', async () => {
    const { status } = await request(ctx.getHttpServer()).get('/n5/collections/nope');

    expect(status).toBe(400);
    expect(service.get).not.toHaveBeenCalled();
  });

  describe('PATCH /n5/collections/:id', () => {
    it('sets the cover', async () => {
      service.update.mockResolvedValue({ id } as never);

      const { status } = await request(ctx.getHttpServer())
        .patch(`/n5/collections/${id}`)
        .send({ coverAssetId: assetId });

      expect(status).toBe(200);
      expect(service.update).toHaveBeenCalledWith(undefined, id, { coverAssetId: assetId });
    });

    it('rejects an empty change', async () => {
      const { status } = await request(ctx.getHttpServer()).patch(`/n5/collections/${id}`).send({});

      expect(status).toBe(400);
      expect(service.update).not.toHaveBeenCalled();
    });
  });

  it('DELETE /n5/collections/:id deletes the collection', async () => {
    const { status } = await request(ctx.getHttpServer()).delete(`/n5/collections/${id}`);

    expect(status).toBe(204);
    expect(service.remove).toHaveBeenCalledWith(undefined, id);
  });

  describe('PUT /n5/collections/:id/assets', () => {
    it('adds assets', async () => {
      service.addAssets.mockResolvedValue({ added: 1 });

      const { status, body } = await request(ctx.getHttpServer())
        .put(`/n5/collections/${id}/assets`)
        .send({ assetIds: [assetId] });

      expect(status).toBe(200);
      expect(body).toEqual({ added: 1 });
      expect(service.addAssets).toHaveBeenCalledWith(undefined, id, { assetIds: [assetId] });
    });

    it.each([
      ['no assets', { assetIds: [] }],
      ['a bad id', { assetIds: ['nope'] }],
    ])('rejects %s', async (_, body) => {
      const { status } = await request(ctx.getHttpServer()).put(`/n5/collections/${id}/assets`).send(body);

      expect(status).toBe(400);
      expect(service.addAssets).not.toHaveBeenCalled();
    });
  });

  it('DELETE /n5/collections/:id/assets removes assets', async () => {
    service.removeAssets.mockResolvedValue({ removed: 1 });

    const { status, body } = await request(ctx.getHttpServer())
      .delete(`/n5/collections/${id}/assets`)
      .send({ assetIds: [assetId] });

    expect(status).toBe(200);
    expect(body).toEqual({ removed: 1 });
    expect(service.removeAssets).toHaveBeenCalledWith(undefined, id, { assetIds: [assetId] });
  });
});
