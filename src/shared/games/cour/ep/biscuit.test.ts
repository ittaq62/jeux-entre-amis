// Le Sablé : un geste soigné passe (chaque forme, dans le temps), un geste pressé ou à côté du trait casse le biscuit.
import { describe, expect, it } from "vitest";
import { carvedShare, carvePoints, newCarve, SAFE_SPEED } from "./biscuit.ts";
import { OUTLINE_N, outline, SHAPES, type ShapeId } from "./shapes.ts";

/**
 * Une main qui suit le contour : `speed` en part de la vitesse sans risque (ralentie dans les angles comme le ferait un
 * joueur attentif si `careful`), `wobble` la dérive lente de part et d'autre du trait, `offset` un écart constant. Rend
 * le travail, s'il a cassé, et le temps passé (secondes).
 */
function trace(shape: ShapeId, o: { speed: number; careful: boolean; wobble: number; offset?: number }) {
  const ol = outline(shape);
  const c = newCarve(shape);
  let t = 1000;
  let broke = false;
  // Un tour et un peu plus, un point toutes les 16 ms
  for (let k = 0; k <= OUTLINE_N + 6 && !broke; k++) {
    const a = k % OUTLINE_N;
    const b = (k + 1) % OUTLINE_N;
    const ax = ol.pts[a * 2]!;
    const ay = ol.pts[a * 2 + 1]!;
    const bx = ol.pts[b * 2]!;
    const by = ol.pts[b * 2 + 1]!;
    const seg = Math.hypot(bx - ax, by - ay);
    const v = SAFE_SPEED * o.speed * (o.careful ? 1 - 0.75 * ol.corner[a]! : 1);
    const n = Math.max(1, Math.ceil(seg / v / 0.016));
    // La normale au trait, pour l'écart
    const nx = -(by - ay) / (seg || 1);
    const ny = (bx - ax) / (seg || 1);
    for (let s = 0; s < n && !broke; s++) {
      t += 16;
      const u = s / n;
      // Une main qui dérive lentement de part et d'autre du trait (pas un bruit à chaque point : un doigt n'en fait pas)
      const drift = (o.offset ?? 0) + o.wobble * Math.sin(t / 240) * 0.5;
      broke = carvePoints(c, [[ax + (bx - ax) * u + nx * drift, ay + (by - ay) * u + ny * drift, t]]);
    }
  }
  return { c, broke, seconds: (t - 1000) / 1000 };
}

describe("Le Sablé, le geste", () => {
  it("un geste soigné détache chaque forme, sans casser, dans le temps de l'épreuve", () => {
    for (const shape of SHAPES) {
      const r = trace(shape, { speed: 0.85, careful: true, wobble: 0.03 });
      expect(r.broke, shape).toBe(false);
      expect(carvedShare(r.c), shape).toBeGreaterThan(0.985);
      expect(r.c.crack, shape).toBeLessThan(0.75);
      expect(r.seconds, shape).toBeLessThan(38);
    }
  });

  it("à toute vitesse, le biscuit casse (même sur le trait)", () => {
    for (const shape of SHAPES) expect(trace(shape, { speed: 2.6, careful: false, wobble: 0.01 }).broke, shape).toBe(true);
  });

  it("à côté du trait, rien ne se creuse et le biscuit casse", () => {
    for (const shape of SHAPES) expect(trace(shape, { speed: 0.8, careful: true, wobble: 0.01, offset: 0.1 }).broke, shape).toBe(true);
  });

  it("sans ralentir dans les angles, l'étoile casse", () => {
    expect(trace("etoile", { speed: 1, careful: false, wobble: 0.015 }).broke).toBe(true);
  });
});
