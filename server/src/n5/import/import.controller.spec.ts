import request from 'supertest';
import { N5ImportController } from 'src/n5/import/import.controller.js';
import { N5ImportService } from 'src/n5/import/import.service.js';
import { ControllerContext, automock, controllerSetup } from 'test/utils.js';

describe(N5ImportController.name, () => {
  let ctx: ControllerContext;
  const service = automock(N5ImportService, { args: [undefined, undefined] as never, strict: false });
  const file = { name: 'DJI_0001.MP4', size: 3_000_000_000, modifiedAt: 1_795_000_000_000 };

  beforeAll(async () => {
    ctx = await controllerSetup(N5ImportController, [{ provide: N5ImportService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  it('POST /n5/import/check says which files were imported', async () => {
    service.check.mockResolvedValue({ imported: [true] });

    const { status, body } = await request(ctx.getHttpServer())
      .post('/n5/import/check')
      .send({ files: [file] });

    expect(status).toBe(200);
    expect(body).toEqual({ imported: [true] });
    expect(service.check).toHaveBeenCalledWith(undefined, { files: [file] });
  });

  it('POST /n5/import/records remembers imported files', async () => {
    const { status } = await request(ctx.getHttpServer())
      .post('/n5/import/records')
      .send({ files: [file] });

    expect(status).toBe(204);
    expect(service.record).toHaveBeenCalledWith(undefined, { files: [file] });
  });

  it('takes what kind of file it is', async () => {
    service.check.mockResolvedValue({ imported: [false] });

    const { status } = await request(ctx.getHttpServer())
      .post('/n5/import/check')
      .send({
        files: [
          { ...file, kind: 'live' },
          { ...file, kind: 'video' },
        ],
      });

    expect(status).toBe(200);
    expect(service.check).toHaveBeenCalledWith(undefined, {
      files: [
        { ...file, kind: 'live' },
        { ...file, kind: 'video' },
      ],
    });
  });

  it.each([
    ['no files', { files: [] }],
    ['a negative size', { files: [{ ...file, size: -1 }] }],
    ['a name with a folder in it', { files: [{ ...file, name: 'DCIM/DJI_0001.MP4' }] }],
    ['no time', { files: [{ name: file.name, size: file.size }] }],
    ['an unknown kind', { files: [{ ...file, kind: 'raw' }] }],
  ])('rejects %s', async (_, body) => {
    const { status } = await request(ctx.getHttpServer()).post('/n5/import/check').send(body);

    expect(status).toBe(400);
    expect(service.check).not.toHaveBeenCalled();
  });
});
