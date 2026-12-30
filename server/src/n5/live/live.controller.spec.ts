import request from 'supertest';
import { N5LiveController } from 'src/n5/live/live.controller.js';
import { N5LiveService } from 'src/n5/live/live.service.js';
import { factory } from 'test/small.factory.js';
import { ControllerContext, automock, controllerSetup } from 'test/utils.js';

describe(N5LiveController.name, () => {
  let ctx: ControllerContext;
  const service = automock(N5LiveService, { args: [undefined, undefined, undefined] as never, strict: false });
  const id = factory.uuid();

  beforeAll(async () => {
    ctx = await controllerSetup(N5LiveController, [{ provide: N5LiveService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  it('GET /n5/assets/:id/frame sends the frame as a JPEG', async () => {
    service.frame.mockResolvedValue(Buffer.from('jpeg'));

    const { status, headers, body } = await request(ctx.getHttpServer()).get(`/n5/assets/${id}/frame?index=47`);

    expect(status).toBe(200);
    expect(headers['content-type']).toBe('image/jpeg');
    expect(Buffer.from(body).toString()).toBe('jpeg');
    expect(service.frame).toHaveBeenCalledWith(undefined, id, 47);
  });

  it.each([
    ['no frame', ''],
    ['a negative frame', '?index=-1'],
    ['not a number', '?index=abc'],
    ['a huge frame', '?index=100000'],
  ])('rejects %s', async (_, query) => {
    const { status } = await request(ctx.getHttpServer()).get(`/n5/assets/${id}/frame${query}`);

    expect(status).toBe(400);
    expect(service.frame).not.toHaveBeenCalled();
  });
});
