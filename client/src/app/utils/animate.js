/**
 * Small animation helpers used by the views:
 *  - animatedNumber() renders a number that counts up/down when it changes
 *  - runCountTweens() starts those count animations after a render
 *  - renderListWithFlip() re-renders a list and slides moved items into place (FLIP technique)
 */
import { prefersReducedMotion } from './dom.js';

const previousValues = new Map();

/**
 * Return HTML for a number. If the value under `key` changed since the last
 * render, the span starts at the old value and runCountTweens() animates it.
 */
export function animatedNumber(key, value, { silentFirstRender = false } = {}) {
  const hadPrevious = previousValues.has(key);
  const previous = hadPrevious ? previousValues.get(key) : silentFirstRender ? 0 : undefined;
  previousValues.set(key, value);
  const changed = previous !== undefined && previous !== value;
  const bump = changed && !silentFirstRender ? ' bump' : '';
  const from = changed ? ` data-from="${previous}"` : '';
  return `<span data-to="${value}" class="cnt${bump}"${from}>${changed ? previous : value}</span>`;
}

/** Forget remembered numbers whose key starts with `prefix` (so they animate again). */
export function forgetNumbers(prefix) {
  for (const key of previousValues.keys()) if (key.startsWith(prefix)) previousValues.delete(key);
}

export function runCountTweens(root) {
  for (const el of root.querySelectorAll('.cnt[data-from]')) {
    const from = Number(el.dataset.from);
    const to = Number(el.dataset.to);
    delete el.dataset.from;
    if (prefersReducedMotion) {
      el.textContent = to;
      continue;
    }
    const start = performance.now();
    const duration = Math.min(900, 250 + Math.abs(to - from) * 40);
    const step = (time) => {
      const progress = Math.min(1, (time - start) / duration);
      const eased = 1 - (1 - progress) ** 3;
      el.textContent = Math.round(from + (to - from) * eased);
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

/** Replace a list's HTML, then animate items that moved and fade in new ones. */
export function renderListWithFlip(container, html) {
  const oldTops = new Map();
  for (const item of container.querySelectorAll(':scope > [data-id]')) {
    oldTops.set(item.dataset.id, item.getBoundingClientRect().top);
  }
  container.innerHTML = html;
  let newIndex = 0;
  for (const item of container.querySelectorAll(':scope > [data-id]')) {
    const oldTop = oldTops.get(item.dataset.id);
    if (oldTop === undefined) {
      item.classList.add('in');
      item.style.animationDelay = `${newIndex++ * 70}ms`;
    } else if (!prefersReducedMotion) {
      const delta = oldTop - item.getBoundingClientRect().top;
      if (Math.abs(delta) > 2) {
        item.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], {
          duration: 520,
          easing: 'cubic-bezier(.2,.8,.2,1)',
        });
      }
    }
  }
}
