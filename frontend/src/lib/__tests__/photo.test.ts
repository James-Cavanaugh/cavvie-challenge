import { expect, it } from "vitest";
import { frameRatio, isCropped } from "../photo";

it("shows ordinary phone photos whole and cuts only extreme shapes", () => {
  expect(isCropped(3024, 4032)).toBe(false);
  expect(isCropped(4032, 3024)).toBe(false);
  expect(isCropped(1080, 1920)).toBe(true);
  expect(frameRatio(1080, 1920)).toBe(0.75);
  expect(frameRatio(4000, 1000)).toBe(2);
});
