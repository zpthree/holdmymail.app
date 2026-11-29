const cardColors = [
  "#12645d",
  "#695c00",
  "#234e93",
  "#673b80",
  "#50586e",
  "#365d38",
];

export function cardColor(id: string) {
  let hash = 0;
  for (const char of id)
    hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return cardColors[hash % cardColors.length];
}
