// Le Tir à la corde : les candidats tirés au sort en équipes, deux par deux de part et d'autre du grand bassin de mousse.
// Chacun a sa jauge : un curseur va et vient de gauche à droite, une zone verte l'attend. On tire en appuyant quand le
// curseur est dans la zone : plus c'est au centre, plus on tire fort. Chaque réussite d'affilée resserre la zone (et la
// série tire plus fort) ; un raté, on glisse un instant et la série repart de zéro. La corde avance du côté de l'équipe
// qui tire le mieux ; l'équipe tirée jusqu'au bord du plongeoir finit dans la mousse.
//
// Le curseur et la place de la zone se calculent de la même façon à l'écran et au serveur (à partir de l'heure du
// serveur), si bien que l'écran montre exactement ce que le serveur jugera, sans attendre le réseau.

import { random, shuffle } from "../../../rng.ts";
import { between, byLevel, clamp, gauss, OUT, PLAYING, r2, SAFE, type EpCtx } from "./common.ts";

/** La corde gagne à cette distance du milieu (mètres) */
export const ROPE_WIN = 2.6;
const TEAMS_S = 6;
const MATCH_S = 30;
const PAUSE_S = 4;
/** Le temps de se mettre en place avant de tirer (« À vos cordes… ») */
const READY_MS = 2400;
/** Le curseur fait l'aller (ou le retour) en ce temps (millisecondes) */
export const SWEEP_MS = 780;
/** La zone à viser : large au départ, plus étroite à chaque réussite d'affilée, jamais en dessous du minimum */
export const ZONE_START = 0.3;
export const ZONE_MIN = 0.13;
const ZONE_SHRINK = 0.85;
/** Après un raté, on glisse : pas de coup pendant ce temps */
export const STUN_MS = 420;
/** Deux coups à moins de cet écart : le second ne compte pas */
export const COOLDOWN_MS = 220;
/** L'effort de chacun retombe s'il ne tire plus (secondes) */
const EFFORT_TAU = 1.2;
/** Ce que vaut l'écart de force entre les deux équipes, en vitesse de corde */
const PULL_K = 1.15;
/** Le « ho… hisse ! » de la foule, pour l'ambiance */
const CHANT_MS = 1700;

export interface CordeState {
  kind: "corde";
  stage: "equipes" | "match" | "pause" | "fin";
  stageAt: number;
  until: number;
  ids: string[];
  st: number[];
  /** L'équipe de chacun */
  team: number[];
  /** Les rencontres, dans l'ordre : les deux équipes */
  matches: [number, number][];
  cur: number;
  /** La corde : positive, elle avance vers la première équipe de la rencontre */
  rope: number;
  vel: number;
  /** Le moment où l'on commence à tirer (heure du serveur) */
  beat0: number;
  /** La jauge de chacun : l'heure d'origine de son curseur, sa graine (la place des zones), ses coups, sa série */
  t0: number[];
  seed: number[];
  taps: number[];
  combo: number[];
  /** Jusqu'à quand il glisse (après un raté) */
  stun: number[];
  /** Son dernier coup (heure du serveur) */
  last: number[];
  /** Son effort, qui retombe s'il ne tire plus ; q : le même ramené entre 0 et 1 (pour l'écran) */
  eff: number[];
  q: number[];
  force: [number, number];
  /** Le gagnant de chaque rencontre jouée */
  winners: number[];
  /** Le prochain « ho… hisse ! » */
  chantAt: number;
  /** La somme de la qualité de ses coups et leur nombre, ratés compris (pour sa moyenne) */
  qs: number[];
  qn: number[];
  /** Les bots : leur prochain coup */
  next: number[];
}

/** Un nombre entre 0 et 1 tiré d'un entier, le même partout (la place des zones) */
function hash01(n: number): number {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}

/** Où est le curseur (0 à gauche, 1 à droite) à cette heure : il va et vient */
export function cursorAt(t0: number, at: number): number {
  let k = ((at - t0) / SWEEP_MS) % 2;
  if (k < 0) k += 2;
  return k <= 1 ? k : 2 - k;
}

/** La zone à viser pour ce coup-ci : son centre et sa largeur (de 0 à 1) */
export function zoneOf(seed: number, taps: number, combo: number): { c: number; w: number } {
  const w = Math.max(ZONE_MIN, ZONE_START * ZONE_SHRINK ** Math.min(combo, 12));
  const c = w / 2 + 0.06 + hash01(seed * 7919 + taps * 104729) * (1 - w - 0.12);
  return { c, w };
}

/** Le verdict d'un coup : -1 à côté, sinon sa qualité (1 au centre de la zone, 0 au bord) */
export function judgeTap(u: number, z: { c: number; w: number }): number {
  const off = Math.abs(u - z.c);
  return off <= z.w / 2 ? 1 - off / (z.w / 2) : -1;
}

/** Ce que tire un coup réussi : plus au centre, plus fort ; la série tire plus fort encore */
export const pullOf = (q: number, combo: number) => (0.55 + 0.45 * q) * (1 + 0.1 * Math.min(combo, 6));

export function cordeStart(ids: string[], now: number, ctx: EpCtx): CordeState {
  const n = ids.length;
  const count = n >= 12 ? 4 : 2;
  const order = shuffle(
    ctx.rng,
    ids.map((_, i) => i),
  );
  const team = ids.map(() => 0);
  order.forEach((i, k) => (team[i] = k % count));
  const matches: [number, number][] =
    count === 4
      ? [
          [0, 1],
          [2, 3],
        ]
      : [[0, 1]];
  const zero = () => ids.map(() => 0);
  return {
    kind: "corde",
    stage: "equipes",
    stageAt: now,
    until: now + TEAMS_S * 1000,
    ids,
    st: zero(),
    team,
    matches,
    cur: 0,
    rope: 0,
    vel: 0,
    beat0: 0,
    t0: zero(),
    seed: ids.map(() => Math.floor(random(ctx.rng) * 1_000_000)),
    taps: zero(),
    combo: zero(),
    stun: zero(),
    last: zero(),
    eff: zero(),
    q: zero(),
    force: [0, 0],
    winners: [],
    chantAt: 0,
    qs: zero(),
    qn: zero(),
    next: zero(),
  };
}

const inMatch = (s: CordeState, i: number) => {
  const m = s.matches[s.cur];
  return Boolean(m && (s.team[i] === m[0] || s.team[i] === m[1]));
};

/** Un coup jugé : réussi, il tire (et la série monte) ; raté, il glisse */
function strike(s: CordeState, i: number, when: number, ctx: EpCtx, quality?: number) {
  const z = zoneOf(s.seed[i]!, s.taps[i]!, s.combo[i]!);
  const q = quality ?? judgeTap(cursorAt(s.t0[i]!, when), z);
  s.last[i] = when;
  s.taps[i] = s.taps[i]! + 1;
  s.qn[i] = s.qn[i]! + 1;
  const id = s.ids[i]!;
  if (q < 0) {
    s.combo[i] = 0;
    s.stun[i] = when + STUN_MS;
    ctx.fx("glisse", { id });
    return;
  }
  s.eff[i] = s.eff[i]! + pullOf(q, s.combo[i]!);
  s.combo[i] = s.combo[i]! + 1;
  s.qs[i] = s.qs[i]! + q;
  if (q >= 0.75) ctx.fx("parfait", { id, a: s.combo[i] });
}

/** Un coup sur la corde ; `at` : l'heure du serveur que l'écran a vue au moment du coup */
export function cordeTap(s: CordeState, id: string, at: number, ctx: EpCtx) {
  const i = s.ids.indexOf(id);
  if (i < 0 || s.stage !== "match" || s.st[i] !== PLAYING || !inMatch(s, i)) return;
  const when = typeof at === "number" && Math.abs(at - ctx.now) <= 350 ? at : ctx.now;
  if (when < s.beat0 || when < s.stun[i]! || when - s.last[i]! < COOLDOWN_MS) return;
  strike(s, i, when, ctx);
}

function startMatch(s: CordeState, now: number, ctx: EpCtx) {
  s.stage = "match";
  s.stageAt = now;
  s.until = now + (ctx.eclair ? MATCH_S * 0.66 : MATCH_S) * 1000 + READY_MS;
  s.rope = 0;
  s.vel = 0;
  s.beat0 = now + READY_MS;
  s.chantAt = s.beat0;
  for (let i = 0; i < s.ids.length; i++) {
    // Chacun son curseur, pas tous en même temps
    s.t0[i] = Math.round(s.beat0 - random(ctx.rng) * SWEEP_MS * 2);
    s.combo[i] = 0;
    s.stun[i] = 0;
    s.last[i] = 0;
    s.eff[i] = 0;
    s.q[i] = 0;
    s.next[i] = s.beat0 + between(ctx.rng, 200, 700);
  }
  ctx.fx("pret", { a: s.cur });
}

export function cordeTick(s: CordeState, ctx: EpCtx) {
  const now = ctx.now;
  if (s.stage === "fin") return;
  if (s.stage === "equipes" || s.stage === "pause") {
    if (now >= s.until) startMatch(s, now, ctx);
    return;
  }
  const m = s.matches[s.cur]!;
  if (now >= s.beat0) {
    const fade = Math.exp(-ctx.dt / EFFORT_TAU);
    for (let i = 0; i < s.ids.length; i++) {
      if (s.st[i] !== PLAYING || !inMatch(s, i)) continue;
      // Les bots (et les absents) tirent à leur rythme ; plus la zone est étroite, plus ils la ratent
      if (ctx.auto(s.ids[i]!) && now >= s.next[i]!) {
        s.next[i] = now + between(ctx.rng, 560, 980);
        if (now >= s.stun[i]!) {
          const lv = ctx.level(s.ids[i]!);
          const z = zoneOf(s.seed[i]!, s.taps[i]!, s.combo[i]!);
          const pHit = byLevel(lv, [0.6, 0.74, 0.86]) * (z.w / ZONE_START) ** 0.45;
          const q = random(ctx.rng) < pHit ? clamp(byLevel(lv, [0.45, 0.6, 0.75]) + gauss(ctx.rng) * 0.18, 0.02, 1) : -1;
          strike(s, i, now, ctx, q);
        }
      }
      s.eff[i] = s.eff[i]! * fade;
      s.q[i] = r2(Math.min(1, s.eff[i]! / 1.6));
    }
    if (now >= s.chantAt) {
      s.chantAt += CHANT_MS;
      ctx.fx("hisse");
    }
  }
  // La force des deux équipes : l'effort moyen de leurs membres, un rien de plus pour l'équipe la plus nombreuse
  const members = (t: number) => s.ids.map((_, i) => i).filter((i) => s.team[i] === t && s.st[i] === PLAYING);
  const a = members(m[0]);
  const b = members(m[1]);
  const mean = (xs: number[]) => (xs.length ? xs.reduce((acc, i) => acc + s.eff[i]!, 0) / xs.length : 0);
  const fa = mean(a) * (1 + 0.03 * (a.length - b.length));
  const fb = mean(b) * (1 + 0.03 * (b.length - a.length));
  s.force = [r2(fa), r2(fb)];
  if (now >= s.beat0) {
    // Celui qui recule perd ses appuis : la corde file d'autant plus vite
    const target = (fa - fb) * PULL_K + s.rope * 0.12 + gauss(ctx.rng) * 0.05;
    s.vel += (target - s.vel) * clamp(2.2 * ctx.dt, 0, 1);
    s.rope += s.vel * ctx.dt;
  }
  const over = Math.abs(s.rope) >= ROPE_WIN || now >= s.until;
  if (!over) return;
  // La rencontre est jouée : l'équipe vers qui la corde a avancé gagne (au bout du temps, celle qui mène)
  const win = s.rope > 0 ? m[0] : s.rope < 0 ? m[1] : random(ctx.rng) < 0.5 ? m[0] : m[1];
  const lose = win === m[0] ? m[1] : m[0];
  s.winners.push(win);
  ctx.fx("tombe", { a: lose, b: s.cur });
  for (let i = 0; i < s.ids.length; i++) {
    if (s.team[i] === lose && s.st[i] === PLAYING) {
      s.st[i] = OUT;
      ctx.out(s.ids[i]!, "mousse");
    } else if (s.team[i] === win && s.st[i] === PLAYING) s.st[i] = SAFE;
  }
  s.rope = clamp(s.rope, -ROPE_WIN - 0.6, ROPE_WIN + 0.6);
  if (s.cur + 1 < s.matches.length) {
    s.cur++;
    s.stage = "pause";
    s.stageAt = now;
    s.until = now + PAUSE_S * 1000;
  } else {
    s.stage = "fin";
    s.stageAt = now;
  }
}

export const cordeOver = (s: CordeState) => s.stage === "fin";

export function cordePerf(s: CordeState, i: number): number {
  const k = s.matches.findIndex((m) => m.includes(s.team[i]!));
  if (s.winners[k] === s.team[i]) return 100;
  return between({ rng: i + 1 }, 0, 1) + (s.qn[i]! > 0 ? (s.qs[i]! / s.qn[i]!) * 10 : 0);
}

export function cordeView(s: CordeState) {
  const { next: _n, eff: _e, last: _l, chantAt: _c, ...rest } = s;
  void _n;
  void _e;
  void _l;
  void _c;
  return { ...rest, rope: r2(s.rope), vel: r2(s.vel) };
}
export type CordeView = ReturnType<typeof cordeView>;
