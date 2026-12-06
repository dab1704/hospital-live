/**
 * Where the camera sits for each part of the story. Each keyframe is
 * [scrollProgress, side, up, forward, lookAhead], in metres relative to the
 * ambulance. Between keyframes the camera glides smoothly.
 */
const CAMERA_KEYFRAMES = [
  [0, 7.5, 2.6, 11, 1], // hero: low and in front, 3/4 view
  [0.1, -7, 3.6, -11, 6],
  [0.25, -10, 16, -20, 10],
  [0.42, 14, 6, 2, 4],
  [0.58, -5, 24, -26, 14], // high chase while the route changes
  [0.72, 9, 4, -9, 8],
  [0.86, -12, 10, -14, 10],
  [1, -16, 12, -10, 16],
];

const smoothstep = (t) => t * t * (3 - 2 * t);

export function cameraOffsetAt(progress) {
  let i = 0;
  while (i < CAMERA_KEYFRAMES.length - 2 && progress > CAMERA_KEYFRAMES[i + 1][0]) i++;
  const from = CAMERA_KEYFRAMES[i];
  const to = CAMERA_KEYFRAMES[i + 1];
  const t = smoothstep(Math.min(1, Math.max(0, (progress - from[0]) / (to[0] - from[0]))));
  const [, side, up, forward, lookAhead] = from.map((value, k) => value + (to[k] - value) * t);
  return { side, up, forward, lookAhead };
}

/**
 * The page text sits on the left on laptops and at the bottom on phones,
 * so we shift the picture right (or up) to keep the ambulance clear of it.
 */
export function framingShift(width) {
  if (width > 900) return { x: -0.2, y: 0 };
  if (width <= 700) return { x: 0, y: 0.2 };
  return { x: -0.12, y: 0 };
}
