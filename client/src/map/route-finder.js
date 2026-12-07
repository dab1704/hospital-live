/**
 * Shortest driving route along the road map (Dijkstra's algorithm).
 *
 *   const finder = createRouteFinder(roads);
 *   finder.route({ lat, lng }, { lat, lng }) → [[lat, lng], ...]  start to end
 *
 * Road segments that share an end point are joined into a graph. Faster
 * roads count as shorter, so routes prefer expressways and main roads like
 * a driver would. A start or end point off the road snaps to the nearest
 * junction. If the two points can't be joined, the route is a straight line.
 */
import { distanceKm } from '../shared/geo.js';

/** Expressways feel shorter than side roads: cost = km × factor. */
const TIER_COST = [0.6, 0.8, 1];

export function createRouteFinder(roads) {
  const ids = new Map(); // "lat,lng" → node number
  const points = []; // node number → [lat, lng]
  const edges = []; // node number → [[neighbour, cost], ...]

  const nodeAt = (lat, lng) => {
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = points.length;
      ids.set(key, id);
      points.push([lat, lng]);
      edges.push([]);
    }
    return id;
  };

  for (let i = 0; i < roads.count; i++) {
    const [lat1, lng1, lat2, lng2] = roads.segment(i);
    const a = nodeAt(lat1, lng1);
    const b = nodeAt(lat2, lng2);
    const cost = distanceKm({ lat: lat1, lng: lng1 }, { lat: lat2, lng: lng2 }) * TIER_COST[roads.tier(i)];
    edges[a].push([b, cost]);
    edges[b].push([a, cost]);
  }

  /** Nearest junction to a place. Only well-connected junctions count, to avoid snapping onto a stray stub. */
  function nearestNode({ lat, lng }) {
    let best = -1;
    let bestDistance = Infinity;
    for (let id = 0; id < points.length; id++) {
      if (edges[id].length < 2) continue;
      const d = (points[id][0] - lat) ** 2 + ((points[id][1] - lng) * 0.975) ** 2;
      if (d < bestDistance) [best, bestDistance] = [id, d];
    }
    return best;
  }

  function route(from, to) {
    const start = nearestNode(from);
    const goal = nearestNode(to);
    const cost = new Float64Array(points.length).fill(Infinity);
    const previous = new Int32Array(points.length).fill(-1);
    const queue = new MinHeap();
    cost[start] = 0;
    queue.push(start, 0);

    while (queue.size) {
      const [node, nodeCost] = queue.pop();
      if (node === goal) break;
      if (nodeCost > cost[node]) continue; // an older, worse entry
      for (const [next, edgeCost] of edges[node]) {
        const candidate = nodeCost + edgeCost;
        if (candidate < cost[next]) {
          cost[next] = candidate;
          previous[next] = node;
          queue.push(next, candidate);
        }
      }
    }

    if (cost[goal] === Infinity)
      return [
        [from.lat, from.lng],
        [to.lat, to.lng],
      ];
    const path = [];
    for (let node = goal; node !== -1; node = previous[node]) path.push(points[node]);
    return [[from.lat, from.lng], ...path.reverse(), [to.lat, to.lng]];
  }

  return { route };
}

/** A binary heap: always hands back the cheapest item first. */
class MinHeap {
  items = [];

  get size() {
    return this.items.length;
  }

  push(value, priority) {
    const items = this.items;
    items.push([value, priority]);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent][1] <= items[i][1]) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }

  pop() {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = left + 1;
        let smallest = i;
        if (left < items.length && items[left][1] < items[smallest][1]) smallest = left;
        if (right < items.length && items[right][1] < items[smallest][1]) smallest = right;
        if (smallest === i) break;
        [items[smallest], items[i]] = [items[i], items[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}
