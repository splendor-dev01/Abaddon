// Solid street furniture: lamp posts, signal poles, tree trunks, hydrants, litter baskets. Each is a circle on the
// ground in a 16 m grid. People are pushed out of them (collision.ts pushOut, through PUSHERS) and driven cars hit
// them like any other obstacle (vehicles/collide.ts). Owners (the city furniture, each detailed district block) add
// and remove their own posts.
export type Post = { x: number; z: number; r: number };
const CS = 16;
const GRID = new Map<number, Post[]>();
const OWN = new Map<string, { k: number; p: Post }[]>();
const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);

export function addPosts(owner: string, list: Post[]) {
  removePosts(owner);
  const mine: { k: number; p: Post }[] = [];
  for (const p of list) {
    const k = key(Math.floor(p.x / CS), Math.floor(p.z / CS));
    let l = GRID.get(k);
    if (!l) GRID.set(k, (l = []));
    l.push(p);
    mine.push({ k, p });
  }
  OWN.set(owner, mine);
}
export function removePosts(owner: string) {
  const mine = OWN.get(owner);
  if (!mine) return;
  for (const { k, p } of mine) {
    const l = GRID.get(k);
    if (!l) continue;
    const i = l.indexOf(p);
    if (i >= 0) l.splice(i, 1);
    if (!l.length) GRID.delete(k);
  }
  OWN.delete(owner);
}
/** Calls fn for every post whose circle may touch the square of half-size r around (x, z). */
export function postsNear(x: number, z: number, r: number, fn: (p: Post) => void) {
  const i0 = Math.floor((x - r - 1) / CS),
    i1 = Math.floor((x + r + 1) / CS),
    j0 = Math.floor((z - r - 1) / CS),
    j1 = Math.floor((z + r + 1) / CS);
  for (let i = i0; i <= i1; i++)
    for (let j = j0; j <= j1; j++) {
      const l = GRID.get(key(i, j));
      if (l) for (const p of l) fn(p);
    }
}
/** Moves f out of any post it overlaps (f has radius r). */
export function pushOutPosts(f: { x: number; z: number }, r: number) {
  const i = Math.floor(f.x / CS),
    j = Math.floor(f.z / CS);
  for (let a = i - 1; a <= i + 1; a++)
    for (let b = j - 1; b <= j + 1; b++) {
      const l = GRID.get(key(a, b));
      if (!l) continue;
      for (const p of l) {
        const dx = f.x - p.x,
          dz = f.z - p.z,
          R = p.r + r;
        const d2 = dx * dx + dz * dz;
        if (d2 >= R * R) continue;
        const d = Math.sqrt(d2) || 1e-3;
        f.x = p.x + (dx / d) * R;
        f.z = p.z + (dz / d) * R;
      }
    }
}
export const postCount = () => {
  let n = 0;
  for (const l of GRID.values()) n += l.length;
  return n;
};
