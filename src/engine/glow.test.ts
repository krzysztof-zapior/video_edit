import { expect, it } from "vitest";
import { BASE_TEXT } from "../model/titles";
import { glowStrength } from "edit-shared/engine/text";

it("builds the glow up after the text appears", () => {
  const s = { ...structuredClone(BASE_TEXT), glow: { color: "#fff", radius: 20, strength: 2, delay: 1, rise: 2 } };
  expect(glowStrength(s, 0.5)).toEqual({ strength: 0, animating: true });
  expect(glowStrength(s, 2).strength).toBeCloseTo(1);
  expect(glowStrength(s, 2).animating).toBe(true);
  expect(glowStrength(s, 5)).toEqual({ strength: 2, animating: false });
  // Pulsing keeps changing after it is fully up.
  const p = { ...s, glow: { ...s.glow, pulse: true } };
  expect(glowStrength(p, 4).animating).toBe(true);
  expect(glowStrength(p, 4).strength).toBeLessThan(2);
});
