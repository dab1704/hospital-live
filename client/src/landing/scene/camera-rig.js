/**
 * The page text sits on the left on laptops and at the bottom on phones,
 * so we shift the picture right (or up) to keep the action clear of it.
 */
export function framingShift(width) {
  if (width <= 700) return { x: 0, y: 0.2 };
  return { x: -0.24, y: 0 };
}
