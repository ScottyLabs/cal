import { expect, it } from "vitest";
import { assignOrgColors, colorOfHost } from "~/app/utils/orgColors";

it("gives eight orgs eight colors, the same ones every time", () => {
  const ids = [8, 16, 24, 32, 1, 9, 17, 25];
  const colors = assignOrgColors(ids);
  expect(new Set(colors.values()).size).toBe(8);
  expect(assignOrgColors(ids)).toEqual(colors);
});

it("keeps the colors when an org is removed", () => {
  const before = assignOrgColors([1, 9, 3]);
  const after = assignOrgColors([9, 3], before);
  expect([after.get(9), after.get(3)]).toEqual([before.get(9), before.get(3)]);
});

it("is the color that everyone sees, unless two of them would have the same", () => {
  const colors = assignOrgColors([1, 2, 9]);
  expect([colors.get(1), colors.get(2)]).toEqual([colorOfHost(1), colorOfHost(2)]);
  expect(colorOfHost(9)).toBe(colorOfHost(1));
  expect(new Set(colors.values()).size).toBe(3);
});

it("repeats colors after the palette runs out", () => {
  const colors = assignOrgColors(Array.from({ length: 20 }, (_, i) => i));
  expect([...colors.values()].every((color) => /^#[0-9a-f]{6}$/.test(color))).toBe(true);
});
