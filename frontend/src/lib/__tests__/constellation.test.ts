import { describe, expect, it } from "vitest";
import { bondsFrom, placeMembers } from "../constellation";
import type { Post } from "../../data/types";

describe("group constellation", () => {
  it("centers the viewer and keeps every member apart and in frame", () => {
    for (const n of [1, 2, 8, 14, 20]) {
      const spots = [...placeMembers(Array.from({ length: n }, (_, i) => String(i)), "0").values()];
      expect(spots).toHaveLength(n);
      expect(spots[0]).toEqual({ x: 50, y: 50 });
      spots.forEach((a, i) => {
        expect(Math.min(a.x, a.y)).toBeGreaterThanOrEqual(9);
        expect(Math.max(a.x, a.y)).toBeLessThanOrEqual(91);
        spots.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(9));
      });
    }
  });
  it("joins people by cheers and comments, ignoring self and old posts", () => {
    const post = (userId: string, createdAt: number) => ({ userId, createdAt, reactions: { "🔥": ["1", "2"] }, comments: [{ userId: "2" }] }) as unknown as Post;
    expect(bondsFrom([post("1", 10), post("1", 1)], 5)).toEqual([{ a: "1", b: "2", count: 2 }]);
  });
});
