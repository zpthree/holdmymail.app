export const STAMP_COLORS = {
  teal: "#12645d",
  ochre: "#695c00",
  cobalt: "#234e93",
  plum: "#673b80",
  slate: "#50586e",
  forest: "#365d38",
  crimson: "#96332c",
  terracotta: "#9c4d28",
  gold: "#ffdf00",
  ink: "#2b2a27",
} as const;

export type StampColor = keyof typeof STAMP_COLORS;

export const STAMP_COLOR_NAMES = Object.keys(STAMP_COLORS) as StampColor[];

const HASH_PALETTE: readonly StampColor[] = [
  "teal",
  "ochre",
  "cobalt",
  "plum",
  "slate",
  "forest",
  "crimson",
  "terracotta",
];

export function isStampColor(value: string): value is StampColor {
  return Object.prototype.hasOwnProperty.call(STAMP_COLORS, value);
}

export function resolveStampColor(color: StampColor | (string & {})): string {
  return isStampColor(color) ? STAMP_COLORS[color] : color;
}

export function stampColorForId(id: string): StampColor {
  let hash = 0;
  for (const char of id) {
    hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  }
  return HASH_PALETTE[hash % HASH_PALETTE.length];
}
