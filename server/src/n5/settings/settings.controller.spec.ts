import request from 'supertest';
import { UserSettingsController } from 'src/n5/settings/settings.controller.js';
import { DEFAULT_USER_SETTINGS, UserSettingsService } from 'src/n5/settings/settings.service.js';
import { ControllerContext, controllerSetup, mockBaseService } from 'test/utils.js';

describe(UserSettingsController.name, () => {
  let ctx: ControllerContext;
  const service = mockBaseService(UserSettingsService);

  beforeAll(async () => {
    ctx = await controllerSetup(UserSettingsController, [{ provide: UserSettingsService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  it('GET /n5/me/settings returns the settings', async () => {
    service.get.mockResolvedValue(DEFAULT_USER_SETTINGS);

    const { status, body } = await request(ctx.getHttpServer()).get('/n5/me/settings');

    expect(status).toBe(200);
    expect(body).toEqual(DEFAULT_USER_SETTINGS);
  });

  it('PUT /n5/me/settings saves what is sent', async () => {
    service.update.mockResolvedValue({ ...DEFAULT_USER_SETTINGS, mode: 'light' });

    const { status } = await request(ctx.getHttpServer()).put('/n5/me/settings').send({ mode: 'light' });

    expect(status).toBe(200);
    expect(service.update).toHaveBeenCalledWith(undefined, { mode: 'light' });
  });
});
