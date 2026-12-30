import request from 'supertest';
import { N5NetworkController } from 'src/n5/network/network.controller.js';
import { ControllerContext, controllerSetup } from 'test/utils.js';

describe(N5NetworkController.name, () => {
  let ctx: ControllerContext;

  beforeAll(async () => {
    ctx = await controllerSetup(N5NetworkController, []);
    return () => ctx.close();
  });

  beforeEach(() => {
    ctx.reset();
  });

  it('GET /n5/me/network is at home from a private address', async () => {
    const { status, body } = await request(ctx.getHttpServer())
      .get('/n5/me/network')
      .set('X-Forwarded-For', '192.168.0.10');

    expect(status).toBe(200);
    expect(body).toEqual({ lan: true });
  });

  it('GET /n5/me/network is at home from the server’s own IPv6 /64, which the proxy names', async () => {
    const { body } = await request(ctx.getHttpServer())
      .get('/n5/me/network')
      .set('X-Forwarded-For', '2001:db8:1:2:aaaa:bbbb:cccc:dddd')
      .set('X-N5-Local', '2001:db8:1:2:1111:2222:3333:4444');

    expect(body).toEqual({ lan: true });
  });

  it('GET /n5/me/network is away from a public address', async () => {
    const { body } = await request(ctx.getHttpServer())
      .get('/n5/me/network')
      .set('X-Forwarded-For', '2001:db8:99:1:5555:6666:7777:8888')
      .set('X-N5-Local', '2001:db8:1:2:1111:2222:3333:4444');

    expect(body).toEqual({ lan: false });
  });
});
