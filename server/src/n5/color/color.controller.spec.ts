import request from 'supertest';
import { N5ColorController } from 'src/n5/color/color.controller.js';
import { N5ColorService } from 'src/n5/color/color.service.js';
import { factory } from 'test/small.factory.js';
import { ControllerContext, automock, controllerSetup } from 'test/utils.js';

describe(N5ColorController.name, () => {
  let ctx: ControllerContext;
  const logger = { setContext: () => {} };
  const service = automock(N5ColorService, {
    args: [undefined, undefined, undefined, undefined, undefined, undefined, undefined, logger] as never,
    strict: false,
  });
  const id = factory.uuid();
  const V2 = 'DJI OSMO Pocket 4P D-Log to Rec.709 V2.0 size33.cube';

  beforeAll(async () => {
    ctx = await controllerSetup(N5ColorController, [{ provide: N5ColorService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  it('GET /n5/spaces/:id/color needs a space id', async () => {
    const { status } = await request(ctx.getHttpServer()).get('/n5/spaces/nope/color');

    expect(status).toBe(400);
    expect(service.getSpaceColor).not.toHaveBeenCalled();
  });

  describe('PUT /n5/spaces/:id/color', () => {
    it('changes a color mode of the space', async () => {
      service.setSpaceColor.mockResolvedValue({ regenerated: 249 });

      const { status, body } = await request(ctx.getHttpServer())
        .put(`/n5/spaces/${id}/color`)
        .send({ profile: 'dji-dlog', enabled: true, lut: V2 });

      expect(status).toBe(200);
      expect(body).toEqual({ regenerated: 249 });
      expect(service.setSpaceColor).toHaveBeenCalledWith(undefined, id, {
        profile: 'dji-dlog',
        enabled: true,
        lut: V2,
      });
    });

    it.each([
      ['an unknown color mode', { profile: 'sony-slog3', enabled: true, lut: null }],
      ['a LUT outside its folder', { profile: 'dji-dlog', enabled: true, lut: '../../x.cube' }],
      ['a missing switch', { profile: 'dji-dlog', lut: null }],
    ])('rejects %s', async (_, body) => {
      const { status } = await request(ctx.getHttpServer()).put(`/n5/spaces/${id}/color`).send(body);

      expect(status).toBe(400);
      expect(service.setSpaceColor).not.toHaveBeenCalled();
    });
  });

  it('GET /n5/assets/:id/color tells the viewer what to use', async () => {
    service.getAssetColor.mockResolvedValue({ assetId: id } as never);

    const { status } = await request(ctx.getHttpServer()).get(`/n5/assets/${id}/color`);

    expect(status).toBe(200);
    expect(service.getAssetColor).toHaveBeenCalledWith(undefined, id);
  });

  describe('PUT /n5/assets/color', () => {
    it('saves a setting for several clips', async () => {
      service.setAssetsColor.mockResolvedValue({ updated: 1 });

      const { status } = await request(ctx.getHttpServer())
        .put('/n5/assets/color')
        .send({ assetIds: [id], restore: null, lut: null });

      expect(status).toBe(200);
      expect(service.setAssetsColor).toHaveBeenCalledWith(undefined, { assetIds: [id], restore: null, lut: null });
    });

    it.each([
      ['no clips', { assetIds: [], restore: true, lut: null }],
      ['a bad id', { assetIds: ['x'], restore: true, lut: null }],
      ['a text switch', { assetIds: [id], restore: 'yes', lut: null }],
    ])('rejects %s', async (_, body) => {
      const { status } = await request(ctx.getHttpServer()).put('/n5/assets/color').send(body);

      expect(status).toBe(400);
      expect(service.setAssetsColor).not.toHaveBeenCalled();
    });
  });

  describe('GET /n5/luts/:profile/:name', () => {
    it('serves the LUT as text that browsers may cache', async () => {
      service.getLut.mockResolvedValue('LUT_3D_SIZE 2');

      const { status, text, headers } = await request(ctx.getHttpServer()).get(
        `/n5/luts/dji-dlog/${encodeURIComponent(V2)}`,
      );

      expect(status).toBe(200);
      expect(text).toBe('LUT_3D_SIZE 2');
      expect(headers['content-type']).toMatch(/^text\/plain/);
      expect(headers['cache-control']).toBe('private, max-age=86400');
      expect(service.getLut).toHaveBeenCalledWith('dji-dlog', V2);
    });

    it('refuses names that leave the LUT folder', async () => {
      const { status } = await request(ctx.getHttpServer()).get(
        `/n5/luts/dji-dlog/${encodeURIComponent('..%2Fx.cube')}`,
      );

      expect(status).toBe(400);
      expect(service.getLut).not.toHaveBeenCalled();
    });
  });

  describe('/n5/library/color', () => {
    it('reads the setting of your own videos', async () => {
      service.getLibraryColor.mockResolvedValue({ profiles: [] });

      const { status, body } = await request(ctx.getHttpServer()).get('/n5/library/color');

      expect(status).toBe(200);
      expect(body).toEqual({ profiles: [] });
    });

    it('changes it, with the same checks as a space', async () => {
      service.setLibraryColor.mockResolvedValue({ regenerated: 3 });

      const ok = await request(ctx.getHttpServer())
        .put('/n5/library/color')
        .send({ profile: 'dji-dlog', enabled: true, lut: V2 });
      expect(ok.status).toBe(200);
      expect(service.setLibraryColor).toHaveBeenCalledWith(undefined, { profile: 'dji-dlog', enabled: true, lut: V2 });

      const bad = await request(ctx.getHttpServer())
        .put('/n5/library/color')
        .send({ profile: 'dji-dlog', enabled: true, lut: '../x.cube' });
      expect(bad.status).toBe(400);
    });
  });
});
