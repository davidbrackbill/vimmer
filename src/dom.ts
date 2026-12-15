type Events = WindowEventMap & HTMLElementEventMap;

export const listen =
  (signal: AbortSignal, capture = false) =>
  <K extends keyof Events>(target: EventTarget, type: K, handler: (event: Events[K]) => void) =>
    target.addEventListener(type, handler as EventListener, { capture, signal });

export function take(event: Event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}

export const isTyping = ({ target }: Event) =>
  target instanceof Element &&
  Boolean(target.closest("input, textarea, [contenteditable], dialog"));
