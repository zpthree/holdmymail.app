// Fallback for browsers without CSS contrast-color(), using the picker's hex colors.
export function contrastInk(color: string) {
  const hex = color.replace(/^#/, "");
  const rgb =
    hex.length === 3 ? [...hex].map((digit) => digit + digit).join("") : hex;
  if (!/^[0-9a-f]{6}$/i.test(rgb)) return "#fff";
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const channel = parseInt(rgb.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05)
    ? "#000"
    : "#fff";
}
