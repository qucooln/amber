import request from 'supertest';
import { N5MigrateController } from 'src/n5/migrate/migrate.controller.js';
import { N5MigrateService } from 'src/n5/migrate/migrate.service.js';
import { ControllerContext, automock, controllerSetup } from 'test/utils.js';

describe(N5MigrateController.name, () => {
  let ctx: ControllerContext;
  const logger = { setContext: () => {} };
  const service = automock(N5MigrateService, {
    args: [undefined, undefined, undefined, undefined, undefined, undefined, logger] as never,
    strict: false,
  });

  beforeAll(async () => {
    ctx = await controllerSetup(N5MigrateController, [{ provide: N5MigrateService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  it.each([
    ['get', '/admin/n5/migrate'],
    ['post', '/admin/n5/migrate/plan'],
    ['post', '/admin/n5/migrate/start'],
    ['post', '/admin/n5/migrate/verify'],
    ['post', '/admin/n5/migrate/hide'],
  ] as const)('%s %s is for admins', async (method, url) => {
    await request(ctx.getHttpServer())[method](url);
    expect(ctx.authenticate).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ adminRoute: true }) }),
    );
  });

  it('starts a plan in the background', async () => {
    service.plan.mockReturnValue({ started: 'planning' });

    const { status, body } = await request(ctx.getHttpServer()).post('/admin/n5/migrate/plan');

    expect(status).toBe(202);
    expect(body).toEqual({ started: 'planning' });
  });

  it('checks the files themselves only when asked to', async () => {
    service.verify.mockReturnValue({ started: 'verifying' });

    await request(ctx.getHttpServer()).post('/admin/n5/migrate/verify').send({});
    await request(ctx.getHttpServer()).post('/admin/n5/migrate/verify').send({ deep: true });

    expect(service.verify.mock.calls.map(([, deep]) => deep)).toEqual([false, true]);
  });
});
