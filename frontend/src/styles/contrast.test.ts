import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const tokens = readFileSync("src/styles/tokens.css", "utf8");

const hex = new Map(
  Array.from(
    tokens.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi),
    ([, key, value]) => [key, value],
  ),
);
function luminance(token: string) {
  const rgb = hex.get(token);
  if (!rgb) throw new Error(`Missing color token: ${token}`);
  const linear = (index: number) => {
    const s = Number.parseInt(rgb.slice(index, index + 2), 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
}

const surfaces = ["bg", "surface", "raised"];
const pairs = [
  ...surfaces.flatMap((surface) =>
    ["text", "muted", "link", "danger", "success", "warning"].map(
      (ink) => [ink, surface, 4.5] as const,
    ),
  ),
  ["on-primary", "primary", 4.5] as const,
  ...surfaces.flatMap((surface) =>
    ["border", "focus"].map((ink) => [ink, surface, 3] as const),
  ),
  ["focus", "primary", 3] as const,
  ["primary", "bg", 3] as const,
];

it.each(pairs)("%s on %s reaches %s:1", (foreground, background, minimum) => {
  const a = luminance(foreground);
  const b = luminance(background);
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  expect(ratio).toBeGreaterThanOrEqual(minimum);
});
