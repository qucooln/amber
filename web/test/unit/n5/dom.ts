import { tick } from 'svelte';
import { page } from 'vitest/browser';

// n5: the screen / fireEvent our specs were written with (testing-library, before v3.4), on top of vitest's browser
// locators. Like testing-library, a string name or text must match exactly.
type Role = Parameters<typeof page.getByRole>[0];
type RoleOptions = { name?: string | RegExp; checked?: boolean };
type Text = string | RegExp;

const roleOptions = (options?: RoleOptions) =>
  typeof options?.name === 'string' ? { ...options, exact: true } : options;
const text = (value: Text) => page.getByText(value, { exact: typeof value === 'string' });

export const screen = {
  getByRole: (role: Role, options?: RoleOptions) => page.getByRole(role, roleOptions(options)).element() as HTMLElement,
  queryByRole: (role: Role, options?: RoleOptions) =>
    page.getByRole(role, roleOptions(options)).query() as HTMLElement | null,
  getAllByRole: (role: Role, options?: RoleOptions) =>
    page.getByRole(role, roleOptions(options)).elements() as HTMLElement[],
  getByText: (value: Text) => text(value).element() as HTMLElement,
  queryByText: (value: Text) => text(value).query() as HTMLElement | null,
  getByTestId: (id: string) => page.getByTestId(id).element() as HTMLElement,
};

const dispatch = async (element: Element, event: Event) => {
  element.dispatchEvent(event);
  await tick();
};

const pointer =
  (type: string) =>
  (element: Element, init: PointerEventInit = {}) =>
    dispatch(element, new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, ...init }));

export const fireEvent = {
  click: async (element: Element) => {
    (element as HTMLElement).click();
    await tick();
  },
  input: async (element: Element, { target }: { target: { value: string } }) => {
    (element as HTMLInputElement).value = target.value;
    await dispatch(element, new Event('input', { bubbles: true }));
  },
  change: async (element: Element, { target }: { target: { value: string } }) => {
    (element as HTMLInputElement).value = target.value;
    await dispatch(element, new Event('change', { bubbles: true }));
  },
  submit: (element: Element) => dispatch(element, new SubmitEvent('submit', { bubbles: true, cancelable: true })),
  blur: async (element: Element) => {
    await dispatch(element, new FocusEvent('blur'));
    await dispatch(element, new FocusEvent('focusout', { bubbles: true }));
  },
  pointerDown: pointer('pointerdown'),
  pointerMove: pointer('pointermove'),
  pointerUp: pointer('pointerup'),
};

// n5 (motion B): what is moving in (the selection's action bar rising…) where it ends up, at once
export const settled = () => {
  for (const animation of document.getAnimations()) {
    if (animation.effect?.getComputedTiming().iterations !== Infinity) {
      animation.finish();
    }
  }
};
