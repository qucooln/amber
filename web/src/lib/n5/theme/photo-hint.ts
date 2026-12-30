import { shortcutLabel, type ActionItem } from '@immich/ui';
import { on } from 'svelte/events';

export const photoShortcut = (shortcuts: ActionItem['shortcuts']) => {
  const key = Array.isArray(shortcuts) ? shortcuts[0] : shortcuts;
  return key ? shortcutLabel(key).replace('ESCAPE', 'Esc').replace('DELETE', 'Del').replace('⇧', '⇧ ') : undefined;
};

let dismiss: (() => void) | undefined;

export const photoHint = (label: string, shortcut?: string) => (node: HTMLElement) => {
  let delay: ReturnType<typeof setTimeout> | undefined;
  let tip: HTMLElement | undefined;
  let listeners: AbortController | undefined;

  const hide = () => {
    clearTimeout(delay);
    listeners?.abort();
    tip?.remove();
    tip = undefined;
    if (dismiss === hide) {
      dismiss = undefined;
    }
  };

  const show = (event: PointerEvent | FocusEvent) => {
    const keyboard = event.type === 'focus';
    if (keyboard ? !node.matches(':focus-visible') : 'pointerType' in event && event.pointerType === 'touch') {
      return;
    }
    dismiss?.();
    if (node.matches(':disabled') || (!keyboard && node.ariaExpanded === 'true')) {
      return;
    }

    dismiss = hide;
    listeners = new AbortController();
    const { signal } = listeners;
    window.addEventListener('scroll', hide, { signal, capture: true, passive: true });
    window.addEventListener('resize', hide, { signal });
    window.addEventListener('blur', hide, { signal });
    delay = setTimeout(
      () => {
        if (!node.matches(':hover, :focus-visible') || node.matches(':disabled, [aria-expanded=true]')) {
          hide();
          return;
        }

        tip = document.createElement('div');
        tip.id = 'sun-tip';
        tip.setAttribute('role', 'tooltip');
        tip.textContent = label;
        if (shortcut) {
          const key = document.createElement('kbd');
          key.textContent = shortcut;
          tip.append(key);
        }
        document.body.append(tip);
        const rect = node.getBoundingClientRect();
        const { offsetHeight: height, offsetWidth: width } = tip;
        const left = Math.min(window.innerWidth - width - 8, Math.max(8, rect.left + (rect.width - width) / 2));
        const top = rect.top < height + 18 ? rect.bottom + 10 : rect.top - height - 10;
        tip.style.left = Math.round(left) + 'px';
        tip.style.top = Math.round(top) + 'px';
      },
      keyboard ? 210 : 430,
    );
  };

  const cleanup = [
    on(node, 'pointerenter', show),
    on(node, 'focus', show),
    on(node, 'pointerdown', hide),
    on(node, 'pointerleave', hide),
    on(node, 'keydown', hide),
    on(node, 'blur', hide),
  ];
  return () => {
    hide();
    for (const remove of cleanup) {
      remove();
    }
  };
};
