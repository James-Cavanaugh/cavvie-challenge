import type { Post } from "../data/types";

/** Percent positions: the viewer in the middle, everyone else around them in a stable order. */
export function placeMembers(ids: string[], meId: string): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  const others = ids.filter((id) => id !== meId);
  if (ids.includes(meId)) out.set(meId, { x: 50, y: 50 });
  // Big groups split over two rings so names keep their distance.
  const inner = others.length > 9 ? Math.floor(others.length * 0.4) : 0;
  const ring = (list: string[], reach: (i: number) => number, turn: number) =>
    list.forEach((id, i) => {
      const angle = (i / list.length) * Math.PI * 2 - Math.PI / 2 + turn;
      out.set(id, { x: 50 + Math.cos(angle) * reach(i), y: 50 + Math.sin(angle) * reach(i) });
    });
  ring(others.slice(0, inner), () => 22, 0.1);
  ring(others.slice(inner), (i) => (inner ? 40 : [31, 40][i % 2]), 0.35);
  return out;
}

export interface Bond {
  a: string;
  b: string;
  count: number;
}

/** Who cheered whom: reactions and comments on posts the viewer can already see. */
export function bondsFrom(posts: Post[], since: number): Bond[] {
  const bonds = new Map<string, Bond>();
  const add = (x: string, y: string) => {
    if (x === y) return;
    const [a, b] = [x, y].sort();
    const bond = bonds.get(`${a}|${b}`) ?? { a, b, count: 0 };
    bond.count++;
    bonds.set(`${a}|${b}`, bond);
  };
  for (const p of posts) {
    if (p.createdAt < since) continue;
    // Several emoji from one person on a post are still one cheer.
    for (const id of new Set(Object.values(p.reactions).flatMap((list) => list ?? []))) add(p.userId, id);
    for (const c of p.comments) add(p.userId, c.userId);
  }
  return [...bonds.values()];
}
