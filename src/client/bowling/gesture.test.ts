import { describe, expect, it } from "vitest";
import { armAngle, liveTilt, release, slantDev, slantName, spinName, type Sample } from "./gesture.ts";

const H = 800;

/** Un geste : on descend de `back` hauteurs d'écran en `tBack` ms, puis on remonte de `up` en `tUp` ms (pas de 10 ms) */
function swing(o: { back?: number; tBack?: number; up?: number; tUp?: number; drift?: number; flick?: number; hold?: number }): Sample[] {
  const { back = 0.25, tBack = 400, up = 0.5, tUp = 160, drift = 0, flick = 0, hold = 0 } = o;
  const out: Sample[] = [];
  let t = 0;
  for (let k = 0; k <= tBack; k += 10) out.push({ t: (t = k), x: 400, y: 500 + (k / tBack) * back * H });
  const y0 = 500 + back * H;
  for (let k = 10; k <= tUp; k += 10) {
    const u = k / tUp;
    // Le coup de poignet : sur les 60 dernières millisecondes, la main part de côté
    const late = Math.max(0, (k - (tUp - 60)) / 60);
    out.push({ t: t + k, x: 400 + u * drift * H + late * flick * H, y: y0 - u * up * H });
  }
  // La main s'arrête, et le doigt se lève un peu plus tard
  if (hold > 0) out.push({ ...out[out.length - 1]!, t: t + tUp + hold });
  return out;
}

describe("bowling : le geste du lancer", () => {
  it("un geste franc et droit : une boule rapide, sans effet, sans écart", () => {
    const r = release(swing({}), H);
    expect(typeof r).toBe("object");
    if (typeof r !== "object") return;
    expect(r.v).toBeGreaterThan(6.5);
    expect(r.v).toBeLessThan(9.5);
    expect(Math.abs(r.s)).toBeLessThan(0.5);
    expect(Math.abs(r.dev)).toBeLessThan(1e-6);
  });

  it("plus le geste est vif, plus la boule va vite", () => {
    const calm = release(swing({ tUp: 260 }), H);
    const fast = release(swing({ tUp: 110 }), H);
    if (typeof calm !== "object" || typeof fast !== "object") throw new Error("pas de lancer");
    expect(fast.v).toBeGreaterThan(calm.v + 1);
  });

  it("un coup de poignet vers la gauche fait courber à gauche, vers la droite à droite", () => {
    const left = release(swing({ flick: -0.06 }), H);
    const right = release(swing({ flick: 0.06 }), H);
    if (typeof left !== "object" || typeof right !== "object") throw new Error("pas de lancer");
    expect(left.s).toBeGreaterThan(8);
    expect(right.s).toBeLessThan(-8);
    expect(spinName(left.s)).toMatch(/gauche/);
  });

  it("un geste qui penche fait dévier la boule, sans donner d'effet, et on le dit", () => {
    const r = release(swing({ drift: 0.15 }), H);
    if (typeof r !== "object") throw new Error("pas de lancer");
    // Un geste qui penche de 30 % : la boule part à plus de 60 cm de sa cible au bout de la piste (la rigole, depuis le
    // milieu)
    expect(r.dev * 18.3).toBeGreaterThan(0.6);
    expect(Math.abs(r.s)).toBeLessThan(2);
    expect(slantName(r.dev)).toBe("geste de travers, à droite");
    const straight = release(swing({}), H);
    if (typeof straight !== "object") throw new Error("pas de lancer");
    expect(slantName(straight.dev)).toBe("");
  });

  it("la main peut s'arrêter un instant avant de lâcher : le lancer part avec la même force", () => {
    const now = release(swing({}), H);
    const late = release(swing({ hold: 120 }), H);
    if (typeof now !== "object" || typeof late !== "object") throw new Error("pas de lancer");
    expect(Math.abs(late.v - now.v)).toBeLessThan(0.3);
    expect(Math.abs(late.s)).toBeLessThan(0.5);
  });

  it("garder le bouton longtemps après avoir poussé, ce n'est pas lancer", () => {
    expect(release(swing({ hold: 600 }), H)).toBe("slow");
  });

  it("sans élan en arrière, ou en poussant trop mollement, la boule ne part pas", () => {
    expect(release(swing({ back: 0.01 }), H)).toBe("back");
    expect(release(swing({ up: 0.1, tUp: 400 }), H)).toBe("slow");
  });

  it("le bras suit la main : en arrière quand on descend, en avant quand on monte", () => {
    const s0 = { t: 0, x: 0, y: 400 };
    expect(armAngle(s0, { t: 1, x: 0, y: 600 }, H)).toBeLessThan(-1);
    expect(armAngle(s0, { t: 1, x: 0, y: 300 }, H)).toBeGreaterThan(0.5);
  });

  it("un geste presque droit pardonne, un geste bien penché part dans la rigole", () => {
    // Au bout de la piste (18,3 m) : penché de 10 %, une dizaine de centimètres ; de 20 %, une trentaine ; de 30 %, plus
    // de 60 cm (depuis le milieu, la boule tombe dans la rigole à partir d'environ 60 cm)
    expect(slantDev(0.1) * 18.3).toBeGreaterThan(0.08);
    expect(slantDev(0.1) * 18.3).toBeLessThan(0.13);
    expect(slantDev(0.2) * 18.3).toBeGreaterThan(0.25);
    expect(slantDev(0.2) * 18.3).toBeLessThan(0.35);
    expect(slantDev(0.3) * 18.3).toBeGreaterThan(0.6);
    expect(slantDev(-0.3)).toBeCloseTo(-slantDev(0.3), 10);
    expect(slantDev(5)).toBeLessThanOrEqual(0.075);
  });

  it("pendant le geste, on lit déjà de combien il penche", () => {
    const pts = swing({ drift: 0.15 });
    const tilt = liveTilt(pts, H);
    expect(tilt).toBeGreaterThan(0.2);
    expect(liveTilt(swing({}), H)).toBeCloseTo(0, 2);
    // Le bras encore en arrière : rien à dire
    expect(liveTilt(pts.slice(0, 3), H)).toBe(0);
  });
});
