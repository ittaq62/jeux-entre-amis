// Frapper le ballon : choisir à qui on le donne, à quelle vitesse, et ce que coûte un geste précipité.

import { BALL_R, cloneBall, GRAVITY, groundSpeedFor, ROLL_DECEL, rollTime, stepBall, type Ball } from "./ball.ts";
import { attackDir, opponent, random, type KickKind, type KickOrder, type Match, type MatchEvent, type Player } from "./model.ts";
import { clamp, DT, GOAL_H, GOAL_HALF, HALF_L, HALF_W, lerp, onPitch } from "./pitch.ts";

/**
 * La précision des tireurs de l'ordinateur, selon le niveau choisi (un humain vise lui-même, et ses coéquipiers jouent
 * au niveau « confirmé ») : un débutant tire plus souvent à côté ou sur le gardien. Entre bots, à 11 contre 11 au
 * niveau « confirmé », près de 6 tirs sur 10 cadrés (avant, 8 sur 10 : presque tout finissait dans les gants du gardien,
 * et l'on ne voyait guère de six mètres ni de poteaux)
 */
const AI_AIM = [5.4, 4.25, 3.4, 2.9];
/** Jusqu'où l'ordinateur ose viser loin du gardien (fraction du demi-but), selon le niveau : un débutant tire sur lui */
const AI_WIDTH: [number, number][] = [
  [0.15, 0.45],
  [0.25, 0.55],
  [0.35, 0.7],
  [0.45, 0.85],
];

/** Le temps que le pied arrive au ballon, selon le geste */
const WINDUP: Record<KickKind, number> = {
  pass: 0.03,
  through: 0.03,
  lob: 0.07,
  cross: 0.09,
  clear: 0.07,
  shot: 0.07,
  finesse: 0.09,
  chip: 0.08,
};

/** Passé ce moment, le frappeur ne peut plus retoucher le ballon tout de suite */
const KICK_LOCK = 0.24;

export function orderKick(p: Player, order: KickOrder) {
  p.order = order;
  p.act = "kick";
  p.actT = WINDUP[order.kind];
}

/** À quel point ce joueur est gêné par l'adversaire le plus proche, de 0 (seul) à 1 (au contact) */
export function pressureOn(m: Match, p: Player): number {
  let best = Infinity;
  for (const q of m.players) {
    if (q.team === p.team || q.off) continue;
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < best) best = d;
  }
  return clamp(1 - best / 5, 0, 1);
}

/** La distance du plus proche adversaire à ce point */
export function openness(m: Match, team: number, x: number, z: number): number {
  let best = Infinity;
  for (const q of m.players) {
    if (q.team === team || q.off || q.act === "down") continue;
    const d = Math.hypot(q.x - x, q.z - z);
    if (d < best) best = d;
  }
  return best;
}

/** La position du dernier défenseur de champ : au-delà, un attaquant est hors-jeu */
export function offsideLine(m: Match, team: 0 | 1): number {
  const dir = attackDir(m, team);
  const depths = m.players.filter((q) => q.team !== team && !q.off).map((q) => q.x * dir);
  depths.sort((a, b) => b - a);
  return Math.max(depths[1] ?? 0, 0);
}

/** Note qui est hors-jeu à l'instant où part la passe */
function markOffside(m: Match, p: Player, kind: "kick" | "free") {
  m.offside = [];
  if (!m.settings.offside || kind === "free") return;
  const dir = attackDir(m, p.team);
  const line = offsideLine(m, p.team);
  const ballAt = m.ball.x * dir;
  for (const q of m.players) {
    if (q.team !== p.team || q.off || q.i === p.i) continue;
    const at = q.x * dir;
    if (at > 0.3 && at > line + 0.25 && at > ballAt + 0.25) m.offside.push(q.i);
  }
}

/**
 * Jusqu'où, de côté, on cherche un receveur pour une passe : presque à angle droit. L'angle compte tant dans le choix
 * que le plus dans l'axe l'emporte toujours ; ce n'est qu'à défaut qu'on va chercher un coéquipier de côté, plutôt
 * qu'envoyer le ballon dans le vide (perdu sept fois sur dix).
 */
export const RECEIVER_MIN_COS = 0.1;

/**
 * Son gardien, lui, ne reçoit que si on le vise vraiment : à 31° près. Assez pour l'atteindre au clavier, dont les huit
 * directions tombent toujours à moins de 22,5° de lui ; pas assez pour qu'une passe en retrait vers un défenseur parte
 * chez lui. Avant, c'était 21° (hors de portée du clavier entre deux directions), et l'écran ne le désignait jamais.
 */
export const KEEPER_MIN_COS = 0.85;

/** Le coéquipier le mieux placé dans la direction demandée : l'angle compte le plus, puis la distance et l'espace autour de lui */
export function pickReceiver(m: Match, p: Player, ax: number, az: number, ahead = false, minCos = RECEIVER_MIN_COS): number {
  let dx = ax;
  let dz = az;
  if (Math.hypot(dx, dz) < 0.2) {
    dx = Math.cos(p.h);
    dz = Math.sin(p.h);
  }
  const l = Math.hypot(dx, dz);
  dx /= l;
  dz /= l;
  const dir = attackDir(m, p.team);
  let best = -1;
  let bestScore = -Infinity;
  for (const q of m.players) {
    if (q.team !== p.team || q.i === p.i || q.off || q.act === "down") continue;
    const rx = q.x - p.x;
    const rz = q.z - p.z;
    const d = Math.hypot(rx, rz);
    if (d < 2.5 || d > 62) continue;
    const c = (rx * dx + rz * dz) / d;
    if (c < minCos) continue;
    if (q.role === "GK" && c < KEEPER_MIN_COS) continue;
    if (ahead && (q.x - p.x) * dir < -4) continue;
    const space = Math.min(openness(m, p.team, q.x, q.z), 9) / 9;
    const score = c * c * 3 - d / 45 + space * 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = q.i;
    }
  }
  return best;
}

/** Ce que l'écran sait d'un joueur pour lui désigner une passe */
export interface PassMate {
  x: number;
  z: number;
  h: number;
  team: number;
  off: boolean;
  keeper: boolean;
}

/**
 * Le coéquipier que l'écran désigne pour la prochaine passe (entouré de bleu ; c'est à lui que le serveur l'enverra) :
 * le plus proche du curseur quand on vise à la souris, sinon le mieux placé dans la direction demandée, comme
 * pickReceiver, son gardien compris. Celui déjà désigné garde un petit avantage, pour que la désignation ne saute pas
 * de l'un à l'autre.
 */
export function designateReceiver(
  mates: readonly PassMate[],
  me: number,
  ax: number,
  az: number,
  cursor: readonly [number, number] | null,
  current: number,
): number {
  const p = mates[me]!;
  let dx = ax;
  let dz = az;
  if (Math.hypot(dx, dz) < 0.2) {
    dx = Math.cos(p.h);
    dz = Math.sin(p.h);
  }
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  let best = -1;
  let score = -Infinity;
  for (let i = 0; i < mates.length; i++) {
    const q = mates[i]!;
    if (i === me || q.team !== p.team || q.off) continue;
    const rx = q.x - p.x;
    const rz = q.z - p.z;
    const d = Math.hypot(rx, rz);
    if (d < 2.5 || d > 62) continue;
    let s: number;
    if (cursor) {
      s = -Math.hypot(q.x - cursor[0], q.z - cursor[1]) + (i === current ? 2.5 : 0);
    } else {
      // Comme sur le serveur : le plus dans l'axe d'abord, mais un coéquipier même assez de côté plutôt que le vide
      const c = (rx * dx + rz * dz) / d;
      if (c < (q.keeper ? KEEPER_MIN_COS : RECEIVER_MIN_COS)) continue;
      s = c * c * 3 - d / 45 + (i === current ? 0.25 : 0);
    }
    if (s > score) {
      score = s;
      best = i;
    }
  }
  return best;
}

/** Trouve la vitesse d'un ballon en cloche pour qu'il retombe à `(tx, tz)` après `T` secondes, en tenant compte de l'air */
function solveLob(b: Ball, tx: number, tz: number, T: number, endY = BALL_R, curl = 0): [number, number, number] {
  let gx = tx;
  let gz = tz;
  let v: [number, number, number] = [0, 0, 0];
  for (let it = 0; it < 3; it++) {
    v = [(gx - b.x) / T, (endY - b.y + 0.5 * GRAVITY * T * T) / T, (gz - b.z) / T];
    const sim = cloneBall(b);
    sim.vx = v[0];
    sim.vy = v[1];
    sim.vz = v[2];
    sim.curl = curl;
    let t = 0;
    while (t < T - 1e-6) {
      stepBall(sim, DT / 2);
      t += DT / 2;
    }
    gx += tx - sim.x;
    gz += tz - sim.z;
  }
  return v;
}

function setBall(b: Ball, v: [number, number, number], curl = 0) {
  b.vx = v[0];
  b.vy = v[1];
  b.vz = v[2];
  b.curl = curl;
}

/** Tourne la direction d'un petit angle : c'est l'imprécision du geste */
function spin(x: number, z: number, angle: number): [number, number] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [x * c - z * s, x * s + z * c];
}

/** La gêne d'un geste : le joueur serré, fatigué, ou qui frappe à l'opposé de sa course, est moins précis */
function clumsiness(m: Match, p: Player, dx: number, dz: number): number {
  const v = Math.hypot(p.vx, p.vz);
  const facing = v > 2 ? (p.vx * dx + p.vz * dz) / (v * Math.max(0.01, Math.hypot(dx, dz))) : 1;
  return 1 + pressureOn(m, p) * 0.9 + (1 - p.stam) * 0.5 + (facing < 0 ? 0.9 * -facing : 0);
}

const noise = (m: Match, amount: number) => (random(m) * 2 - 1) * amount;

/** Celui que l'humain voyait désigné à l'écran, s'il peut encore recevoir ; sinon on en cherche un dans la direction demandée */
function receiverOf(m: Match, p: Player, o: KickOrder, ahead = false): number {
  const q = o.to >= 0 ? m.players[o.to] : undefined;
  if (q && q.team === p.team && q.i !== p.i && !q.off) return q.i;
  return pickReceiver(m, p, o.ax, o.az, ahead);
}

/** La vitesse d'une passe de `d` mètres à son arrivée : assez sèche pour ne pas traîner */
export const passArrival = (d: number, power: number) => clamp(14 + d * 0.32, 14, 26) * (0.88 + power * 0.28);

/** La vitesse d'une frappe, selon la jauge et le talent du tireur */
export const shotSpeed = (power: number, sho: number) => lerp(21, 26 + sho * 15, power);

/** Une passe à terre vers un coéquipier qui court : où viser, à quelle vitesse, et en combien de temps elle arrive */
export function planPass(bx: number, bz: number, qx: number, qz: number, qvx: number, qvz: number, power: number) {
  let tx = qx;
  let tz = qz;
  let v = 12;
  let t = 0;
  for (let it = 0; it < 3; it++) {
    const d = Math.hypot(tx - bx, tz - bz);
    v = groundSpeedFor(d, passArrival(d, power));
    t = Math.min(rollTime(v, d), 3);
    tx = qx + qvx * t * 0.8;
    tz = qz + qvz * t * 0.8;
  }
  return { tx, tz, v, t };
}

/** Le point visé par une passe en profondeur : devant le receveur, un peu vers la direction demandée */
export function throughTarget(qx: number, qz: number, dir: number, ax: number, az: number, power: number): [number, number] {
  const stick = Math.hypot(ax, az);
  let rx = dir + (stick > 0.2 ? (ax / stick) * 0.3 : 0);
  let rz = stick > 0.2 ? (az / stick) * 0.7 : -qz * 0.02;
  const l = Math.hypot(rx, rz);
  rx /= l;
  rz /= l;
  const lead = 5 + power * 13;
  return onPitch(qx + rx * lead, qz + rz * lead, 2);
}

/** La vitesse de cette passe en profondeur, pour que le ballon et le receveur arrivent ensemble */
export function planThrough(bx: number, bz: number, qx: number, qz: number, tx: number, tz: number) {
  const d = Math.max(1, Math.hypot(tx - bx, tz - bz));
  const t = Math.max(0.45, Math.hypot(tx - qx, tz - qz) / 10);
  return { v: clamp(d / t + (ROLL_DECEL * t) / 2, 13, 33), t };
}

/**
 * Si c'est un humain qui donne, il prend aussitôt le receveur, qui part tout seul à la rencontre du ballon : ses touches
 * ne reprennent la main qu'au contrôle, sans quoi la touche encore enfoncée l'emmènerait loin de la passe.
 */
function takeOver(m: Match, q: Player) {
  if (q.human !== null || q.role === "GK") return;
  const h = m.humans.find((o) => o.team === q.team && m.players[o.active]?.i === m.lastTouch);
  if (!h) return;
  const old = m.players[h.active];
  if (old) old.human = null;
  h.active = q.i;
  q.human = h.id;
}

function firePass(m: Match, p: Player, o: KickOrder) {
  const b = m.ball;
  const to = receiverOf(m, p, o);
  let tx: number;
  let tz: number;
  let v: number;
  const skill = p.stats.pas / 100;
  if (to >= 0) {
    const q = m.players[to]!;
    // On vise là où il sera, pas là où il est
    const plan = planPass(b.x, b.z, q.x, q.z, q.vx, q.vz, o.power);
    tx = plan.tx;
    tz = plan.tz;
    v = plan.v;
    m.pass = { from: p.i, to, x: tx, z: tz, until: m.t + Math.min(rollTime(v, Math.hypot(tx - b.x, tz - b.z)), 3) + 0.9, at: m.t };
    // L'humain prend tout de suite celui qui va recevoir le ballon
    takeOver(m, q);
  } else {
    // Personne dans cette direction : une passe dans l'espace
    const l = Math.hypot(o.ax, o.az) || 1;
    const dist = 8 + o.power * 24;
    const ax = l < 0.2 ? Math.cos(p.h) : o.ax / l;
    const az = l < 0.2 ? Math.sin(p.h) : o.az / l;
    tx = b.x + ax * dist;
    tz = b.z + az * dist;
    v = groundSpeedFor(dist, 5);
    m.pass = null;
  }
  const d = Math.max(0.1, Math.hypot(tx - b.x, tz - b.z));
  // Une passe vers un coéquipier désigné part droit : elle doit arriver dans ses pieds
  const aimed = p.human !== null && to >= 0 ? 0.2 : 1.5;
  const err = (1.04 - skill) * 0.16 * clumsiness(m, p, tx - p.x, tz - p.z) * aimed;
  const [dx, dz] = spin((tx - b.x) / d, (tz - b.z) / d, noise(m, err));
  setBall(b, [dx * v, 0, dz * v]);
  b.y = BALL_R;
  m.stats[p.team].passes++;
}

function fireThrough(m: Match, p: Player, o: KickOrder) {
  const b = m.ball;
  const dir = attackDir(m, p.team);
  const to = receiverOf(m, p, o, true);
  if (to < 0) return firePass(m, p, o);
  const q = m.players[to]!;
  const [tx, tz] = o.px !== undefined && o.pz !== undefined ? [o.px, o.pz] : throughTarget(q.x, q.z, dir, o.ax, o.az, o.power);
  const d = Math.max(1, Math.hypot(tx - b.x, tz - b.z));
  const { v, t: runT } = planThrough(b.x, b.z, q.x, q.z, tx, tz);
  const skill = p.stats.pas / 100;
  const err = (1.05 - skill) * 0.17 * clumsiness(m, p, tx - p.x, tz - p.z) * (p.human !== null ? 0.3 : 1);
  const [dx, dz] = spin((tx - b.x) / d, (tz - b.z) / d, noise(m, err));
  setBall(b, [dx * v, 0, dz * v]);
  b.y = BALL_R;
  takeOver(m, q);
  m.pass = { from: p.i, to, x: tx, z: tz, until: m.t + runT + 1, at: m.t };
  m.stats[p.team].passes++;
}

function fireLob(m: Match, p: Player, o: KickOrder) {
  const b = m.ball;
  const stick = Math.hypot(o.ax, o.az);
  const to = receiverOf(m, p, o);
  let tx: number;
  let tz: number;
  if (o.px !== undefined && o.pz !== undefined) {
    tx = o.px;
    tz = o.pz;
  } else if (to >= 0) {
    const q = m.players[to]!;
    const d0 = Math.hypot(q.x - b.x, q.z - b.z);
    const t0 = 0.6 + d0 * 0.03;
    tx = q.x + q.vx * t0 * 0.9;
    tz = q.z + q.vz * t0 * 0.9;
  } else {
    const dist = 12 + o.power * 30;
    tx = b.x + (stick > 0.2 ? o.ax / stick : Math.cos(p.h)) * dist;
    tz = b.z + (stick > 0.2 ? o.az / stick : Math.sin(p.h)) * dist;
  }
  [tx, tz] = onPitch(tx, tz, 1.5);
  const d = Math.max(1, Math.hypot(tx - b.x, tz - b.z));
  const T = clamp(0.58 + d * 0.028, 0.65, 1.9) * (o.kind === "cross" ? 0.88 : 1);
  const skill = p.stats.pas / 100;
  const err = (1.05 - skill) * 2.4 * (d / 22) * clumsiness(m, p, tx - p.x, tz - p.z) * (p.human !== null ? 0.35 : 1);
  setBall(b, solveLob(b, tx + noise(m, err), tz + noise(m, err), T, 1.0));
  if (to >= 0) {
    takeOver(m, m.players[to]!);
    m.pass = { from: p.i, to, x: tx, z: tz, until: m.t + T + 0.9, at: m.t };
  } else m.pass = null;
  m.stats[p.team].passes++;
}

function fireClear(m: Match, p: Player, o: KickOrder) {
  const b = m.ball;
  const dir = attackDir(m, p.team);
  const stick = Math.hypot(o.ax, o.az);
  let dx = stick > 0.2 ? o.ax / stick : dir;
  let dz = stick > 0.2 ? o.az / stick : Math.sign(p.z || 1) * 0.5;
  const l = Math.hypot(dx, dz);
  dx /= l;
  dz /= l;
  m.pass = null;
  if (p.human === null && p.role !== "GK") {
    // Le défenseur de l'ordinateur sous pression : loin devant, peu importe où (en touche, c'est très bien aussi)
    [dx, dz] = spin(dx, dz, noise(m, 0.18));
    const v = 25 + o.power * 10;
    setBall(b, [dx * v * 0.87, v * 0.5, dz * v * 0.87]);
    return;
  }
  // Le gardien, et tout dégagement d'un humain : une chandelle qui part où on la vise, d'autant plus loin qu'on a chargé
  // (de 30 à 65 m), et qui retombe sur le terrain. Avant, elle partait à plus de 90 m, et finissait le plus souvent dehors.
  [dx, dz] = spin(dx, dz, noise(m, p.human !== null ? 0.05 : 0.12));
  let dist = CLEAR_MIN + clamp(o.power, 0, 1) * (CLEAR_MAX - CLEAR_MIN);
  let v = solveClear(b, dx, dz, dist);
  for (let k = 0; k < 10 && dist > 14 && !landsIn(b, v); k++) {
    dist *= 0.86;
    v = solveClear(b, dx, dz, dist);
  }
  setBall(b, v);
}

const CLEAR_MIN = 30;
const CLEAR_MAX = 65;

/** La chandelle d'un dégagement qui retombe à `dist` mètres dans cette direction (plus elle va loin, plus elle monte) */
function solveClear(b: Ball, dx: number, dz: number, dist: number): [number, number, number] {
  const T = clamp(1.2 + dist * 0.026, 1.6, 2.9);
  return solveLob(b, b.x + dx * dist, b.z + dz * dist, T);
}

/** Le ballon frappé ainsi reste-t-il sur le terrain, rebonds et roulé compris ? */
function landsIn(b: Ball, v: [number, number, number]): boolean {
  const sim = cloneBall(b);
  [sim.vx, sim.vy, sim.vz] = v;
  for (let t = 0; t < 7; t += DT) {
    stepBall(sim, DT);
    if (Math.abs(sim.x) > HALF_L - 0.5 || Math.abs(sim.z) > HALF_W - 0.5) return false;
    if (sim.y <= BALL_R + 0.01 && Math.hypot(sim.vx, sim.vz) < 2) return true;
  }
  return true;
}

function fireShot(m: Match, p: Player, o: KickOrder, ev: MatchEvent[]) {
  const b = m.ball;
  const end = attackDir(m, p.team);
  const gx = end * HALF_L;
  const d = Math.hypot(gx - b.x, b.z);
  const sho = p.stats.sho / 100;
  // Vers quel côté du but : l'humain l'indique au stick, sinon on prend le poteau opposé
  const ours = m.humans.some((h) => h.team === p.team);
  const level = ours ? 2 : clamp(m.settings.level, 0, 3);
  const [w0, w1] = p.human !== null ? [0.5, 0.85] : (AI_WIDTH[level] ?? [0.35, 0.7]);
  const stick = Math.abs(o.az) > 0.12 ? o.az : -Math.sign(p.z || 1) * (w0 + random(m) * (w1 - w0));
  const aimZ = o.pz ?? clamp(stick, -1, 1) * GOAL_HALF * 0.9;
  // Un humain qui vise un coin y va : il est plus précis que l'ordinateur de son niveau
  const aim = p.human !== null ? 0.75 : (AI_AIM[level] ?? 1.35);
  const clumsy = clumsiness(m, p, gx - p.x, aimZ - p.z) * aim;
  m.shotDist = d;

  if (o.kind === "chip") {
    const T = clamp(0.72 + d * 0.026, 0.78, 1.5);
    const err = (1.05 - sho) * 2.2 * clumsy;
    setBall(b, solveLob(b, gx, aimZ * 0.6 + noise(m, err), T, 1.5 + noise(m, err * 0.5)));
  } else {
    const finesse = o.kind === "finesse";
    // Un simple appui part déjà avec du répondant : la jauge sert à aller au-delà
    const speed = shotSpeed(o.power, sho) * (finesse ? 0.84 : 1);
    const t = d / speed;
    // Trop de force, et ça passe au-dessus : c'est là tout le jeu de la jauge
    const over = Math.max(0, o.power - 0.82) * (1.25 - sho) * 13;
    const low = lerp(0.35, 1.5, o.power * o.power);
    const calm = m.restart?.kind === "penalty" ? 0.6 : 1;
    const spread = ((1.14 - sho) * 0.2 + Math.max(0, d - 16) * 0.0036) * clumsy * (finesse ? 0.8 : 1) * calm;
    const curl = finesse ? -end * Math.sign(stick) * (5 + sho * 5) : 0;
    const yT = clamp(low + over + noise(m, spread * d * 0.55), 0.1, 9);
    const [dx, dz] = spin((gx - b.x) / d, (aimZ - b.z) / d, noise(m, spread));
    const vy = (yT - b.y + 0.5 * GRAVITY * t * t) / t;
    setBall(b, [dx * speed, vy, dz * speed], curl);
    if (finesse) b.vz -= curl * t * 0.42 * Math.sign(b.vx || 1);
  }
  // On regarde si elle cadre, pour les statistiques
  const sim = cloneBall(b);
  let guard = 0;
  while (sim.x * end < HALF_L && guard++ < 120) stepBall(sim, DT);
  const onTarget = sim.x * end >= HALF_L && Math.abs(sim.z) < GOAL_HALF && sim.y < GOAL_H;
  m.stats[p.team].shots++;
  if (onTarget) m.stats[p.team].onTarget++;
  m.shotAt = m.t;
  m.shotBy = p.i;
  m.pass = null;
  ev.push({ k: "shot", p: p.i, power: o.power });
}

/** Le pied arrive au ballon : on applique l'ordre. Le ballon quitte le joueur. */
export function releaseKick(m: Match, p: Player, ev: MatchEvent[], fromRestart = false) {
  const o = p.order;
  p.order = null;
  if (!o) return;
  m.owner = -1;
  markOffside(m, p, fromRestart && m.restart?.kind !== "free" ? "free" : "kick");
  m.assistBy = m.lastTouch !== p.i && m.players[m.lastTouch]?.team === p.team ? m.lastTouch : m.assistBy;
  m.lastTouch = p.i;
  m.kickAt = m.t;
  m.kickTeam = p.team;
  p.lockedUntil = m.t + KICK_LOCK;
  if (o.kind === "pass") firePass(m, p, o);
  else if (o.kind === "through") fireThrough(m, p, o);
  else if (o.kind === "lob" || o.kind === "cross") fireLob(m, p, o);
  else if (o.kind === "clear") fireClear(m, p, o);
  else fireShot(m, p, o, ev);
  ev.push({ k: "kick", p: p.i, power: o.power, kind: o.kind });
}

/** La passe en profondeur qui vaut la peine : d'autant plus intéressante que l'attaquant part seul */
export function runSpaceAhead(m: Match, q: Player): number {
  const dir = attackDir(m, q.team);
  const line = offsideLine(m, q.team);
  return clamp(HALF_L - Math.max(line, q.x * dir), 0, 40) * (Math.abs(q.z) < HALF_W - 4 ? 1 : 0.7);
}

export const opposite = opponent;
