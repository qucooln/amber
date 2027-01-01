import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import request from 'supertest';
import { N5ViewerController } from 'src/n5/viewer/viewer.controller.js';
import { N5ViewerService } from 'src/n5/viewer/viewer.service.js';
import { ControllerContext, controllerSetup } from 'test/utils.js';

describe(N5ViewerController.name, () => {
  let ctx: ControllerContext;
  const service = { login: vi.fn(), me: vi.fn(), save: vi.fn(), list: vi.fn(), archive: vi.fn() };
  const login = { login: 'family', password: 'example for tests' };
  beforeAll(async () => {
    ctx = await controllerSetup(N5ViewerController, [{ provide: N5ViewerService, useValue: service }]);
    return () => ctx.close();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    ctx.reset();
  });
  it('requires the regular admin guard for account management', async () => {
    ctx.authenticate.mockRejectedValue(new UnauthorizedException());
    await request(ctx.getHttpServer()).get('/n5/viewer/admin').expect(401);
    expect(ctx.authenticate).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ adminRoute: true }) }),
    );
    expect(service.list).not.toHaveBeenCalled();
  });
  it('does not issue an application session and does not serialize a viewer token', async () => {
    service.login.mockResolvedValue({ token: 'only-in-cookie', account: { id: 'viewer' } });
    const result = await request(ctx.getHttpServer()).post('/n5/viewer/login').send(login).expect(200);
    expect(result.body).toEqual({ id: 'viewer' });
    expect(result.headers['set-cookie']).toHaveLength(1);
    expect(result.headers['set-cookie'][0]).toMatch(
      /^amber_viewer_session=only-in-cookie;.*Path=\/api\/n5\/viewer;.*HttpOnly; SameSite=Strict/,
    );
    expect(result.headers['cache-control']).toContain('no-store');
    expect(ctx.authenticate).not.toHaveBeenCalled();
  });
  it('rejects a cross-site viewer login', async () => {
    await request(ctx.getHttpServer())
      .post('/n5/viewer/login')
      .set('Sec-Fetch-Site', 'cross-site')
      .send(login)
      .expect(403);
    expect(service.login).not.toHaveBeenCalled();
  });
  it('blocks viewer reads while the browser holds a regular library session', () => {
    const controller = new N5ViewerController(service as unknown as N5ViewerService);
    const mixed = {
      headers: {},
      cookies: { immich_access_token: 'regular', amber_viewer_session: 'viewer' },
    } as unknown as Request;
    expect(() => controller.me(mixed)).toThrow(ForbiddenException);
    expect(service.me).not.toHaveBeenCalled();
  });
  it('requires a permission revision, an account and a nonempty explicit download list', async () => {
    await request(ctx.getHttpServer()).get('/n5/viewer/items?revision=1').expect(400);
    await request(ctx.getHttpServer()).post('/n5/viewer/archive').send({ ids: [] }).expect(400);
    expect(service.archive).not.toHaveBeenCalled();
  });
});
