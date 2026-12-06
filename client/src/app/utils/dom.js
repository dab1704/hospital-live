/** Tiny DOM helpers so view code stays short and readable. */

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/** Escape text before putting it inside an HTML string. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** Call `handler(button, event)` when a <button> inside `container` is clicked. */
export function onButtonClick(container, handler) {
  container.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button && container.contains(button)) handler(button, event);
  });
}

export const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
