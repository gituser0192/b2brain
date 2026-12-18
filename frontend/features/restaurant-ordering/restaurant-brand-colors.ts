export function brandTextColor(hex: string): "#ffffff" | "#111111" {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return "#ffffff";
  const channels = [1, 3, 5].map(index => {
    const v = parseInt(hex.slice(index, index + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
  return luminance > 0.179 ? "#111111" : "#ffffff";
}
