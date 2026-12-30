import request from 'supertest';
import { N5ProjectController } from 'src/n5/project/project.controller.js';
import { N5ProjectService } from 'src/n5/project/project.service.js';
import { factory } from 'test/small.factory.js';
import { ControllerContext, automock, controllerSetup } from 'test/utils.js';

describe(N5ProjectController.name, () => {
  let ctx: ControllerContext;
  const service = automock(N5ProjectService, {
    args: [undefined, undefined, undefined, { setContext: () => {} }] as never,
    strict: false,
  });
  const id = factory.uuid();
  const assetId = factory.uuid();

  beforeAll(async () => {
    ctx = await controllerSetup(N5ProjectController, [{ provide: N5ProjectService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  it('GET /n5/projects lists the projects', async () => {
    service.list.mockResolvedValue([]);

    const { status, body } = await request(ctx.getHttpServer()).get('/n5/projects');

    expect(status).toBe(200);
    expect(body).toEqual([]);
  });

  it('POST /n5/projects makes a project', async () => {
    const { status } = await request(ctx.getHttpServer()).post('/n5/projects').send({ name: '青岚&白屿_201510' });

    expect(status).toBe(201);
    expect(service.create).toHaveBeenCalledWith(undefined, { name: '青岚&白屿_201510' });
  });

  it('POST /n5/projects needs a name', async () => {
    const { status } = await request(ctx.getHttpServer()).post('/n5/projects').send({ name: '' });

    expect(status).toBe(400);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('GET /n5/projects/exports is not taken for a project id', async () => {
    service.exports.mockResolvedValue({ running: false, items: [] });

    const { status, body } = await request(ctx.getHttpServer()).get('/n5/projects/exports');

    expect(status).toBe(200);
    expect(body).toEqual({ running: false, items: [] });
    expect(service.get).not.toHaveBeenCalled();
  });

  it('POST /n5/projects/exports/cancel stops exporting', async () => {
    service.cancel.mockResolvedValue({ cancelled: 2 });

    const { status, body } = await request(ctx.getHttpServer()).post('/n5/projects/exports/cancel');

    expect(status).toBe(200);
    expect(body).toEqual({ cancelled: 2 });
  });

  it('POST /n5/projects/:id/export exports the chosen assets', async () => {
    service.export.mockResolvedValue({ queued: 1, skipped: 0, bytes: 10, notAllowed: 0 });

    const { status } = await request(ctx.getHttpServer())
      .post(`/n5/projects/${id}/export`)
      .send({ assetIds: [assetId] });

    expect(status).toBe(200);
    expect(service.export).toHaveBeenCalledWith(undefined, id, { assetIds: [assetId] });
  });

  it('POST /n5/projects/:id/export takes asset ids only', async () => {
    const { status } = await request(ctx.getHttpServer())
      .post(`/n5/projects/${id}/export`)
      .send({ assetIds: ['not-an-id'] });

    expect(status).toBe(400);
  });

  it('POST /n5/projects/:id/files/delete deletes copies', async () => {
    service.deleteFiles.mockResolvedValue({ deleted: 1 });

    const { status } = await request(ctx.getHttpServer())
      .post(`/n5/projects/${id}/files/delete`)
      .send({ paths: ['素材/2015-10-18/a.MP4'] });

    expect(status).toBe(200);
    expect(service.deleteFiles).toHaveBeenCalledWith(undefined, id, { paths: ['素材/2015-10-18/a.MP4'] });
  });
});
