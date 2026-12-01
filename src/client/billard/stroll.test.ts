import { describe, expect, it } from "vitest";
import { BODY, resolve, Stroller, type Box } from "./stroll.ts";

const TABLE: Box = { minX: -1.6, maxX: 1.6, minZ: -1, maxZ: 1 };

describe("se promener dans la salle", () => {
  it("on ne traverse pas la table : on glisse le long de son bord", () => {
    const s = new Stroller([TABLE], 4, 3);
    s.place(0, 1.6, 0); // devant le grand côté, le regard vers la table (−z)
    for (let i = 0; i < 120; i++) {
      s.step(1 / 60, { forward: 1, side: 0.6, turn: 0 });
      // Jamais dans la table (il peut en contourner le coin)
      const px = Math.max(TABLE.minX, Math.min(TABLE.maxX, s.x));
      const pz = Math.max(TABLE.minZ, Math.min(TABLE.maxZ, s.z));
      expect(Math.hypot(s.x - px, s.z - pz)).toBeGreaterThanOrEqual(BODY - 1e-6);
    }
    // Il a glissé vers la droite (+x) le long du bord
    expect(s.x).toBeGreaterThan(0.5);
  });

  it("on reste dans la salle", () => {
    const s = new Stroller([], 3, 2);
    s.place(0, 0, Math.PI / 2); // le regard vers −x
    for (let i = 0; i < 400; i++) s.step(1 / 60, { forward: 1, side: 0, turn: 0 });
    expect(s.x).toBeCloseTo(-3 + BODY, 5);
  });

  it("on n'entre pas dans le coin de celui qui vise", () => {
    const [x, z] = resolve(0.1, 0.05, BODY, [], [{ x: 0, z: 0, r: 0.8 }], 5, 5);
    expect(Math.hypot(x, z)).toBeCloseTo(0.8 + BODY, 5);
  });

  it("au milieu d'un meuble, on en sort par le côté le plus proche", () => {
    const [x, z] = resolve(1.5, 0, BODY, [TABLE], [], 5, 5);
    expect(x).toBeCloseTo(TABLE.maxX + BODY, 5);
    expect(z).toBe(0);
  });

  it("la caméra suit derrière lui sans sortir de la salle", () => {
    const s = new Stroller([], 3, 2);
    s.place(0, 1.6, 0); // dos au mur du fond (+z)
    const c = s.camera(-0.8);
    expect(c.pos[2]).toBeLessThanOrEqual(2 - 0.12 + 1e-9);
    expect(c.look[2]).toBeLessThan(s.z);
  });
});
