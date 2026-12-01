// Le mode libre : se lever et se promener dans la salle, sa queue à la main, pendant que les autres jouent (ou, pour qui
// joue, s'éloigner de la table pour regarder le coup d'ailleurs, puis revenir viser). Ici la partie sans dessin : le
// personnage est un disque qui avance, tourne, glisse le long des meubles (des rectangles), ne sort pas de la salle et
// n'entre pas dans le coin de celui qui vise. La caméra le suit, un peu en arrière et au-dessus, sans passer les murs.

/** Un meuble vu d'en haut (repère de la scène : x, z) */
export interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Un disque à ne pas franchir (celui qui vise et sa queue) */
export interface Disc {
  x: number;
  z: number;
  r: number;
}

/** Le rayon du personnage vu d'en haut, et sa vitesse */
export const BODY = 0.26;
export const STROLL_SPEED = 1.6;

/** Le point (px, pz) du rectangle le plus proche de (x, z) */
function closest(b: Box, x: number, z: number): [number, number] {
  return [Math.max(b.minX, Math.min(b.maxX, x)), Math.max(b.minZ, Math.min(b.maxZ, z))];
}

/**
 * Pousse le disque (x, z, r) hors des rectangles, des disques interdits et des murs (|x| ≤ hx, |z| ≤ hz) ; renvoie la
 * position corrigée. Plusieurs passes : un coin entre deux meubles se règle aussi.
 */
export function resolve(
  x: number,
  z: number,
  r: number,
  boxes: readonly Box[],
  discs: readonly Disc[],
  hx: number,
  hz: number,
): [number, number] {
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const b of boxes) {
      const [px, pz] = closest(b, x, z);
      const dx = x - px,
        dz = z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        x = px + (dx / d) * r;
        z = pz + (dz / d) * r;
      } else {
        // Le centre est dans le rectangle : on sort par le côté le plus proche
        const out = [
          [b.minX - r - x, 0],
          [b.maxX + r - x, 0],
          [0, b.minZ - r - z],
          [0, b.maxZ + r - z],
        ].sort((a, c) => Math.hypot(a[0]!, a[1]!) - Math.hypot(c[0]!, c[1]!))[0]!;
        x += out[0]!;
        z += out[1]!;
      }
      moved = true;
    }
    for (const c of discs) {
      const dx = x - c.x,
        dz = z - c.z;
      const d = Math.hypot(dx, dz);
      const need = c.r + r;
      if (d >= need) continue;
      const k = d > 1e-6 ? need / d : 0;
      x = d > 1e-6 ? c.x + dx * k : c.x + need;
      z = d > 1e-6 ? c.z + dz * k : c.z;
      moved = true;
    }
    x = Math.max(-hx + r, Math.min(hx - r, x));
    z = Math.max(-hz + r, Math.min(hz - r, z));
    if (!moved) break;
  }
  return [x, z];
}

/** Ce que demandent les touches ou la manette : avancer (−1 à 1), aller de côté (−1 à 1), tourner (rad/s) */
export interface StrollInput {
  forward: number;
  side: number;
  turn: number;
}

/** Le promeneur : où il est, vers où il regarde (son devant est −z tourné de yaw, comme les personnages) */
export class Stroller {
  x = 0;
  z = 0;
  yaw = 0;
  /** Le regard plus ou moins vers le bas (rad, positif : vers le bas ; on le règle en glissant) */
  pitch = 0;
  moving = false;

  constructor(
    private boxes: Box[],
    private hx: number,
    private hz: number,
  ) {}

  setWorld(boxes: Box[], hx: number, hz: number) {
    this.boxes = boxes;
    this.hx = hx;
    this.hz = hz;
  }

  place(x: number, z: number, yaw: number, discs: readonly Disc[] = []) {
    this.yaw = yaw;
    [this.x, this.z] = resolve(x, z, BODY, this.boxes, discs, this.hx, this.hz);
  }

  /** Une image : on tourne, on avance dans le sens du regard, on glisse le long de ce qu'on touche */
  step(dt: number, input: StrollInput, discs: readonly Disc[] = []) {
    this.yaw += input.turn * dt;
    const f = Math.max(-1, Math.min(1, input.forward));
    const s = Math.max(-1, Math.min(1, input.side));
    const len = Math.hypot(f, s);
    const k = len > 1 ? 1 / len : 1;
    const fx = -Math.sin(this.yaw),
      fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw),
      rz = -Math.sin(this.yaw);
    const v = STROLL_SPEED * dt * k;
    const nx = this.x + (fx * f + rx * s) * v;
    const nz = this.z + (fz * f + rz * s) * v;
    const [x, z] = resolve(nx, nz, BODY, this.boxes, discs, this.hx, this.hz);
    this.moving = Math.hypot(x - this.x, z - this.z) > 1e-4;
    this.x = x;
    this.z = z;
  }

  /**
   * La caméra qui le suit : derrière lui, au-dessus et un peu sur sa droite (sa grosse tête ne cache pas ce qu'il
   * regarde) ; `floor` : la hauteur du sol. Jamais hors de la salle : contre un mur, elle se rapproche.
   */
  camera(floor: number): { pos: [number, number, number]; look: [number, number, number] } {
    const back = 2.1,
      right = 0.45,
      ahead = 2.4;
    const fx = -Math.sin(this.yaw),
      fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw),
      rz = -Math.sin(this.yaw);
    let cx = this.x - fx * back + rx * right,
      cz = this.z - fz * back + rz * right;
    cx = Math.max(-this.hx + 0.12, Math.min(this.hx - 0.12, cx));
    cz = Math.max(-this.hz + 0.12, Math.min(this.hz - 0.12, cz));
    const eye = floor + 2.2;
    const lx = this.x + fx * ahead,
      lz = this.z + fz * ahead;
    const dist = Math.hypot(lx - cx, lz - cz);
    return {
      pos: [cx, eye, cz],
      look: [lx, eye - Math.tan(0.28 + this.pitch) * dist, lz],
    };
  }
}
