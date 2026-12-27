/** The edge of the window the navigation bar sits on. */
export type NavPosition = 'left' | 'top' | 'right' | 'bottom';

export const NAV_POSITIONS: NavPosition[] = ['left', 'top', 'right', 'bottom'];

/** The edge closest to a point inside a box, measured relative to the box's size. */
export function nearestEdge(x: number, y: number, width: number, height: number): NavPosition {
  const distance: Record<NavPosition, number> = {
    left: x / width, right: 1 - x / width, top: y / height, bottom: 1 - y / height,
  };
  return NAV_POSITIONS.reduce((best, edge) => (distance[edge] < distance[best] ? edge : best));
}
