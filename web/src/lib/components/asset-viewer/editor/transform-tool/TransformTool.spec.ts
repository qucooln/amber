import { transformManager } from '#lib/managers/edit/transform-manager.svelte.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { page } from 'vitest/browser';
import TransformTool from './TransformTool.svelte';

const button = (name: string) => page.getByRole('button', { name, exact: true });

afterEach(() => transformManager.reset());

it('keeps the original ratio distinct from presets and unlocks it on reset', async () => {
  transformManager.cropImageSize = { width: 3000, height: 2000 };
  await renderWithTooltips(TransformTool, {});
  const original = button('crop_aspect_ratio_original');
  await original.click();
  await expect.element(original).toHaveAttribute('aria-pressed', 'true');
  await expect.element(button('3:2')).toHaveAttribute('aria-pressed', 'false');
  expect(transformManager.keepAspectRatio(400, 200)).toEqual({ newWidth: 300, newHeight: 200 });
  expect(transformManager.adjustDimensions(300, 150, 'original', 800, 800, 50)).toEqual({
    newWidth: 300,
    newHeight: 200,
  });

  await button('editor_rotate_right').click();
  await expect.element(original).toHaveAttribute('aria-pressed', 'true');
  await transformManager.resetAllChanges();
  await expect.element(button('crop_aspect_ratio_free')).toHaveAttribute('aria-pressed', 'true');
  expect(transformManager.keepAspectRatio(400, 200)).toEqual({ newWidth: 400, newHeight: 200 });
});

it('updates the selected preset when rotating an image', async () => {
  await renderWithTooltips(TransformTool, {});
  await button('16:9').click();
  await expect.element(button('16:9')).toHaveAttribute('aria-pressed', 'true');
  await button('editor_rotate_right').click();
  await expect.element(button('9:16')).toHaveAttribute('aria-pressed', 'true');
  await expect.element(button('16:9')).toHaveAttribute('aria-pressed', 'false');
});
