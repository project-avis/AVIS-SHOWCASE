export const CONTACT_GAP = 1e-4;

type LeanDirection = -1 | 0 | 1;
type Axis = readonly [number, number];
type Point = [number, number];

export type ContactBox = {
  halfDepth: number;
  halfHeight: number;
  angle: number;
  direction: LeanDirection;
  y: number;
};

/** 盒底贴地时的中心高度（不含 SHELF_Y）。 */
export function shelfCenterY(halfDepth: number, halfHeight: number, angle: number) {
  return halfDepth * Math.sin(angle) + halfHeight * Math.cos(angle);
}

function axesOf(box: ContactBox): [Axis, Axis] {
  if (box.direction === 0) return [[1, 0], [0, 1]];
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  return [
    [cos, -box.direction * sin],
    [box.direction * sin, cos],
  ];
}

function cornersOf(box: ContactBox, mirror: 1 | -1): Point[] {
  const [u, v] = axesOf(box);
  const corners: Point[] = [];
  for (const su of [-1, 1]) {
    for (const sv of [-1, 1]) {
      corners.push([
        (su * box.halfDepth * u[0] + sv * box.halfHeight * v[0]) * mirror,
        box.y + su * box.halfDepth * u[1] + sv * box.halfHeight * v[1],
      ]);
    }
  }
  return corners;
}

function dot([x, y]: Point, [nx, ny]: Axis) {
  return x * nx + y * ny;
}

/**
 * 同向倚靠且 A 倾角不大于 B：A 修正到 B 的倾角，两接触面共面。
 * 返回 A 中心相对 B 中心的 x 偏移（两边均已按共同倾角落地）。
 */
export function flushOffsetX(moving: ContactBox, support: ContactBox, angle: number) {
  const reach = Math.sin(angle) * (support.y - moving.y) + moving.halfDepth + support.halfDepth + CONTACT_GAP;
  return -moving.direction * (reach / Math.cos(angle));
}

/**
 * A 以当前倾角落在 B 上：沿 A 的倾斜方向平移至首次接触（SAT）。
 * 返回 A 中心相对 B 中心的 x 偏移；方向为 -1 时通过镜像求解。
 */
export function contactOffsetX(moving: ContactBox, support: ContactBox) {
  const mirror: 1 | -1 = moving.direction === -1 ? -1 : 1;
  const movingCorners = cornersOf(moving, mirror);
  const supportCorners = cornersOf(support, mirror);
  let offset = -Infinity;
  for (const axis of [...axesOf(moving), ...axesOf(support)]) {
    const mirrored: Axis = mirror === -1 ? [axis[0], -axis[1]] : axis;
    const nx = Math.abs(mirrored[0]);
    if (nx < 1e-9) continue;
    const oriented: Axis = mirrored[0] < 0 ? [-mirrored[0], -mirrored[1]] : mirrored;
    let maxMoving = -Infinity;
    for (const corner of movingCorners) maxMoving = Math.max(maxMoving, dot(corner, oriented));
    let minSupport = Infinity;
    for (const corner of supportCorners) minSupport = Math.min(minSupport, dot(corner, oriented));
    offset = Math.max(offset, (minSupport - maxMoving) / nx);
  }
  return mirror * offset - moving.direction * CONTACT_GAP;
}
