// Le Tir à la corde : la jauge (le curseur, la zone qui se resserre), les coups jugés comme à l'écran, et une équipe qui
// vise juste bat une équipe de bots.
import { describe, expect, it } from "vitest";
import type { BotLevel } from "../config.ts";
import type { EpCtx } from "./common.ts";
import { cordeStart, cordeTap, cordeTick, cursorAt, judgeTap, SWEEP_MS, ZONE_MIN, ZONE_START, zoneOf, type CordeState } from "./corde.ts";

function ctxAt(now: number, humans: Set<string>, level: BotLevel = "moyen"): EpCtx {
  return {
    now,
    dt: 0.05,
    rng: { rng: 4242 },
    auto: (id) => !humans.has(id),
    level: () => level,
    keep: 8,
    eclair: false,
    out: () => {},
    fx: () => {},
  };
}

describe("Le Tir à la corde, la jauge", () => {
  it("le curseur va et vient d'un bout à l'autre", () => {
    expect(cursorAt(1000, 1000)).toBe(0);
    expect(cursorAt(1000, 1000 + SWEEP_MS / 2)).toBeCloseTo(0.5);
    expect(cursorAt(1000, 1000 + SWEEP_MS)).toBeCloseTo(1);
    expect(cursorAt(1000, 1000 + SWEEP_MS * 1.5)).toBeCloseTo(0.5);
    expect(cursorAt(1000, 1000 + SWEEP_MS * 2)).toBeCloseTo(0);
  });

  it("la zone se resserre avec la série, sans descendre sous le minimum, et reste dans la jauge", () => {
    expect(zoneOf(7, 0, 0).w).toBeCloseTo(ZONE_START);
    expect(zoneOf(7, 1, 3).w).toBeLessThan(zoneOf(7, 1, 2).w);
    expect(zoneOf(7, 1, 40).w).toBeCloseTo(ZONE_MIN);
    for (let t = 0; t < 200; t++) {
      const z = zoneOf(12345, t, t % 9);
      expect(z.c - z.w / 2).toBeGreaterThanOrEqual(0);
      expect(z.c + z.w / 2).toBeLessThanOrEqual(1);
    }
  });

  it("au centre, la meilleure note ; au bord, presque rien ; à côté, raté", () => {
    const z = { c: 0.5, w: 0.2 };
    expect(judgeTap(0.5, z)).toBe(1);
    expect(judgeTap(0.59, z)).toBeGreaterThan(0);
    expect(judgeTap(0.59, z)).toBeLessThan(0.2);
    expect(judgeTap(0.65, z)).toBe(-1);
  });
});

/** Une rencontre où les vrais joueurs tapent pile quand leur curseur passe au centre de la zone (ou n'importe quand) */
function play(aim: "centre" | "spam"): { s: CordeState; humansWon: boolean } {
  const ids = Array.from({ length: 8 }, (_, k) => `c${k}`);
  let now = 100_000;
  const s = cordeStart(ids, now, ctxAt(now, new Set()));
  // Les humains : toute l'équipe de la première rencontre
  const humans = new Set(ids.filter((_, i) => s.team[i] === s.matches[0]![0]));
  for (let k = 0; k < 20 * 60 && s.stage !== "fin"; k++) {
    now += 50;
    const ctx = ctxAt(now, humans);
    for (const id of humans) {
      const i = s.ids.indexOf(id);
      if (s.stage !== "match" || now < s.beat0) continue;
      if (aim === "spam") {
        cordeTap(s, id, now, ctx);
        continue;
      }
      // Le moment de ce pas où le curseur passe au centre de sa zone
      const z = zoneOf(s.seed[i]!, s.taps[i]!, s.combo[i]!);
      for (let t = now - 50; t <= now; t += 5) {
        if (Math.abs(cursorAt(s.t0[i]!, t) - z.c) < 0.01) {
          cordeTap(s, id, t, ctx);
          break;
        }
      }
    }
    cordeTick(s, ctx);
    if (s.cur > 0) break;
  }
  const humanTeam = s.matches[0]![0];
  return { s, humansWon: s.winners[0] === humanTeam };
}

describe("Le Tir à la corde, une rencontre", () => {
  it("une équipe qui vise juste bat une équipe de bots moyens", () => {
    const { humansWon, s } = play("centre");
    expect(humansWon).toBe(true);
    // Leur série monte : la zone est au plus étroit
    const i = s.ids.findIndex((_, k) => s.team[k] === s.matches[0]![0]);
    expect(s.qs[i]! / s.qn[i]!).toBeGreaterThan(0.85);
  });

  it("taper sans arrêt ne sert à rien : les coups trop rapprochés ne comptent pas, les ratés font glisser", () => {
    const { humansWon, s } = play("spam");
    expect(humansWon).toBe(false);
    const i = s.ids.findIndex((_, k) => s.team[k] === s.matches[0]![0]);
    // Pas un coup tous les 50 ms : la plupart sont refusés (délai entre deux coups, glissades)
    expect(s.qn[i]!).toBeLessThan(400);
  });
});
