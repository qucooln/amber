import request from 'supertest';
import { N5OrganizeController } from 'src/n5/organize/organize.controller.js';
import { N5OrganizeService } from 'src/n5/organize/organize.service.js';
import { N5UploadService } from 'src/n5/organize/upload.service.js';
import { factory } from 'test/small.factory.js';
import { ControllerContext, automock, controllerSetup } from 'test/utils.js';

describe(N5OrganizeController.name, () => {
  let ctx: ControllerContext;
  const logger = { setContext: () => {} };
  const service = automock(N5OrganizeService, {
    args: [undefined, undefined, undefined, undefined, logger] as never,
    strict: false,
  });
  const uploads = automock(N5UploadService, {
    args: [undefined, undefined, undefined, logger] as never,
    strict: false,
  });
  const id = factory.uuid();
  const assetId = factory.uuid();

  beforeAll(async () => {
    ctx = await controllerSetup(N5OrganizeController, [
      { provide: N5OrganizeService, useValue: service },
      { provide: N5UploadService, useValue: uploads },
    ]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    uploads.resetAllMocks();
    ctx.reset();
  });

  it('GET /n5/spaces/:id/folders lists the folders', async () => {
    service.tree.mockResolvedValue({ roots: [] });

    const { status, body } = await request(ctx.getHttpServer()).get(`/n5/spaces/${id}/folders`);

    expect(status).toBe(200);
    expect(body).toEqual({ roots: [] });
  });

  it('POST /n5/spaces/:id/folders makes a folder', async () => {
    service.createFolder.mockResolvedValue({ ok: true } as never);

    const { status } = await request(ctx.getHttpServer())
      .post(`/n5/spaces/${id}/folders`)
      .send({ parent: '/footage/video', name: 'day2' });

    expect(status).toBe(201);
    expect(service.createFolder).toHaveBeenCalledWith(undefined, id, { parent: '/footage/video', name: 'day2' });
  });

  describe('POST /n5/spaces/:id/organize/move', () => {
    it('moves clips and folders', async () => {
      service.move.mockResolvedValue({ results: [] });

      const { status } = await request(ctx.getHttpServer())
        .post(`/n5/spaces/${id}/organize/move`)
        .send({ assetIds: [assetId], target: '/footage/video/精选' });

      expect(status).toBe(200);
      expect(service.move).toHaveBeenCalledWith(undefined, id, {
        assetIds: [assetId],
        folders: [],
        target: '/footage/video/精选',
      });
    });

    it.each([
      ['nothing to move', { target: '/footage/video' }],
      ['no target', { assetIds: [assetId] }],
      ['a bad clip id', { assetIds: ['nope'], target: '/footage/video' }],
    ])('rejects %s', async (_, body) => {
      const { status } = await request(ctx.getHttpServer()).post(`/n5/spaces/${id}/organize/move`).send(body);

      expect(status).toBe(400);
      expect(service.move).not.toHaveBeenCalled();
    });
  });

  describe('POST /n5/spaces/:id/organize/delete', () => {
    it('deletes clips and folders', async () => {
      service.remove.mockResolvedValue({ results: [] });

      const { status } = await request(ctx.getHttpServer())
        .post(`/n5/spaces/${id}/organize/delete`)
        .send({ folders: ['/footage/video/青岚'] });

      expect(status).toBe(200);
      expect(service.remove).toHaveBeenCalledWith(undefined, id, { assetIds: [], folders: ['/footage/video/青岚'] });
    });

    it('rejects nothing to delete', async () => {
      const { status } = await request(ctx.getHttpServer()).post(`/n5/spaces/${id}/organize/delete`).send({});

      expect(status).toBe(400);
      expect(service.remove).not.toHaveBeenCalled();
    });
  });

  describe('POST /n5/spaces/:id/organize/rename', () => {
    it('renames a clip', async () => {
      service.rename.mockResolvedValue({ ok: true } as never);

      const { status } = await request(ctx.getHttpServer())
        .post(`/n5/spaces/${id}/organize/rename`)
        .send({ assetId, name: '日落' });

      expect(status).toBe(200);
      expect(service.rename).toHaveBeenCalledWith(undefined, id, { assetId, name: '日落' });
    });

    it.each([
      ['both a clip and a folder', { assetId, folder: '/footage/video/a', name: 'x' }],
      ['neither', { name: 'x' }],
    ])('rejects %s', async (_, body) => {
      const { status } = await request(ctx.getHttpServer()).post(`/n5/spaces/${id}/organize/rename`).send(body);

      expect(status).toBe(400);
      expect(service.rename).not.toHaveBeenCalled();
    });
  });

  it('POST /n5/spaces/:id/upload streams the body into the footage folder', async () => {
    uploads.upload.mockResolvedValue({ path: '/footage/video/青岚/a.MP4', name: 'a.MP4', size: 4 });

    const { status, body } = await request(ctx.getHttpServer())
      .post(`/n5/spaces/${id}/upload`)
      .query({ folder: '/footage/video/青岚', name: 'a.MP4' })
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('clip'));

    expect(status).toBe(201);
    expect(body).toEqual({ path: '/footage/video/青岚/a.MP4', name: 'a.MP4', size: 4 });
    expect(uploads.upload).toHaveBeenCalledWith(
      undefined,
      id,
      { folder: '/footage/video/青岚', name: 'a.MP4' },
      expect.anything(),
      4,
    );
  });

  it('GET /n5/spaces/:id/recycle and POST .../recycle/restore|purge', async () => {
    service.recycle.mockResolvedValue([]);
    service.restore.mockResolvedValue({ results: [] });
    service.purgeNow.mockResolvedValue({ results: [] });
    const entry = factory.uuid();

    const server = ctx.getHttpServer();
    const list = await request(server).get(`/n5/spaces/${id}/recycle`);
    const restore = await request(server)
      .post(`/n5/spaces/${id}/recycle/restore`)
      .send({ ids: [entry] });
    const purge = await request(server)
      .post(`/n5/spaces/${id}/recycle/purge`)
      .send({ ids: [entry] });
    const empty = await request(server).post(`/n5/spaces/${id}/recycle/restore`).send({ ids: [] });

    expect([list.status, restore.status, purge.status, empty.status]).toEqual([200, 200, 200, 400]);
    expect(service.restore).toHaveBeenCalledWith(undefined, id, { ids: [entry] });
    expect(service.purgeNow).toHaveBeenCalledWith(undefined, id, { ids: [entry] });
  });
});
