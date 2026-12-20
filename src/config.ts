/**
 * Centralized asset and optical shader configuration.
 * Replace any file in public/images/ with your own portrait image —
 * no animation or shader edits are required.
 */
export const PORTRAIT_ASSETS = {
  front: '/images/portrait-front.jpg',
  middle: '/images/portrait-middle.jpg',
  back: '/images/portrait-back.jpg',
} as const;

export const CARD_CONFIG = {
  /** Tall editorial portrait ratio matching the reference silhouette */
  width: 2.52,
  height: 3.68,
  /** Physical acrylic slab thickness */
  depth: 0.06,
  cornerRadius: 0.145,
  bevelThickness: 0.013,
  bevelSize: 0.013,
  /** Number of vertical lenticular cylindrical ribs across the card width */
  ribCount: 68,
} as const;
