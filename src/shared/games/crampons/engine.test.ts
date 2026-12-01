import { describe, expect, it } from "vitest";
import { BALL_R, groundSpeedFor, makeBall, rollTime, stepBall } from "./ball.ts";
import type { TeamSetup } from "./clubs.ts";
import { designateReceiver, pickReceiver } from "./kicks.ts";
import { createMatch, foulCard, pushAction, setInput, stepMatch } from "./match.ts";
import { stateKey } from "./view.ts";
import { attackDir, CELEBRATION_RUN, type Match, type MatchEvent, type MatchSettings, type Team } from "./model.ts";
import { DT, GOAL_H, GOAL_HALF, HALF_L, HALF_W } from "./pitch.ts";

const teams: [TeamSetup, TeamSetup] = [
  { name: "A", formation: "433", rating: 76 },
  { name: "B", formation: "442", rating: 76 },
];
const settings = (over: Partial<MatchSettings> = {}): MatchSettings => ({
  halfMinutes: 2,
  side: 11,
  level: 2,
  offside: true,
  fouls: true,
  draw: "none",
  ...over,
});

function play(m: Match, until: (e: MatchEvent[]) => boolean, limit = 60000): MatchEvent[] {
  for (let i = 0; i < limit && m.phase !== "over"; i++) {
    const ev = stepMatch(m);
    if (until(ev)) return ev;
  }
  return [];
}

/** Attend que le jeu ait repris après le coup d'envoi */
function toPlay(m: Match) {
  for (let i = 0; i < 400 && m.phase !== "play"; i++) stepMatch(m);
  expect(m.phase).toBe("play");
}

/** Pose le ballon libre à un endroit, avec une vitesse */
function setBall(m: Match, x: number, y: number, z: number, vx: number, vy: number, vz: number, last: number) {
  Object.assign(m.ball, { x, y, z, vx, vy, vz, curl: 0 });
  m.owner = -1;
  m.lastTouch = last;
  m.pass = null;
  for (const p of m.players) {
    if (Math.abs(p.x - x) < 25 && Math.abs(p.z - z) < 25 && p.role !== "GK") p.x = -attackDir(m, p.team) * 30;
    if (p.role === "GK") p.x = attackDir(m, p.team) * -HALF_L + attackDir(m, p.team) * 0.5;
    p.lockedUntil = m.t + 1;
  }
}

describe("le ballon", () => {
  it("une passe à terre s'arrête là où la formule le prévoit", () => {
    const b = makeBall(0, 0);
    const v = groundSpeedFor(20, 0);
    b.vx = v;
    for (let i = 0; i < 600; i++) stepBall(b, DT);
    expect(b.x).toBeCloseTo(20, 0);
    expect(b.vx).toBe(0);
  });

  it("le temps de trajet d'une passe est juste", () => {
    const b = makeBall(0, 0);
    const v = groundSpeedFor(15, 8);
    const t = rollTime(v, 15);
    b.vx = v;
    let time = 0;
    while (b.x < 15 && time < 10) {
      stepBall(b, DT);
      time += DT;
    }
    expect(Math.abs(time - t)).toBeLessThan(0.08);
  });

  it("il retombe et finit par rouler", () => {
    const b = makeBall(0, 0);
    b.vy = 8;
    b.vx = 6;
    for (let i = 0; i < 300; i++) stepBall(b, DT);
    expect(b.y).toBeCloseTo(BALL_R, 2);
    expect(b.vy).toBe(0);
  });

  it("une frappe sur le poteau rebondit au lieu de le traverser", () => {
    const b = makeBall(HALF_L - 2, GOAL_HALF);
    b.y = 1;
    b.vx = 30;
    b.vy = 2;
    const hits: string[] = [];
    for (let i = 0; i < 12; i++) hits.push(...stepBall(b, DT));
    expect(hits).toContain("post");
    expect(b.x).toBeLessThan(HALF_L);
  });

  it("une frappe sous la barre finit dans les filets sans passer au travers", () => {
    const b = makeBall(HALF_L - 3, 0);
    b.y = 1.2;
    b.vx = 34;
    b.vy = 3;
    for (let i = 0; i < 60; i++) stepBall(b, DT);
    expect(b.x).toBeLessThan(HALF_L + 2.4);
    expect(b.y).toBeLessThan(GOAL_H);
  });
});

describe("un match", () => {
  it("l'ordinateur joue un match entier, sans valeur absurde, ballon et joueurs restant au stade", () => {
    for (const seed of [11, 22, 33]) {
      const m = createMatch(settings(), teams, [], seed);
      let steps = 0;
      let sane = true;
      while (m.phase !== "over" && steps++ < 30000) {
        stepMatch(m);
        const b = m.ball;
        sane &&= Number.isFinite(b.x + b.y + b.z + b.vx + b.vy + b.vz);
        for (const p of m.players) {
          sane &&= Number.isFinite(p.x + p.z + p.h);
          if (!p.off) sane &&= Math.abs(p.x) < HALF_L + 4 && Math.abs(p.z) < HALF_W + 4;
        }
      }
      expect(sane).toBe(true);
      expect(m.phase).toBe("over");
      expect(m.period).toBe(2);
      expect(m.flipped).toBe(true);
      expect(m.goals.length).toBe(m.score[0] + m.score[1]);
    }
  });

  it("à graine égale, deux matchs sont identiques", () => {
    const run = () => {
      const m = createMatch(settings(), teams, [], 7);
      while (m.phase !== "over") stepMatch(m);
      return [m.score, m.stats, m.t];
    };
    expect(run()).toEqual(run());
  });

  it("on joue aussi à 5 et à 7", () => {
    for (const side of [5, 7]) {
      const m = createMatch(settings({ side }), teams, [], 5);
      expect(m.players.length).toBe(side * 2);
      while (m.phase !== "over") stepMatch(m);
      expect(m.stats[0].passes + m.stats[1].passes).toBeGreaterThan(5);
    }
  });

  it("un ballon qui entre dans le but compte pour l'attaquant, et le coup d'envoi revient à l'équipe qui a encaissé", () => {
    const m = createMatch(settings(), teams, [], 3);
    toPlay(m);
    const end = attackDir(m, 0);
    setBall(m, end * (HALF_L - 1), 1, 0, end * 25, 0, 0, 9);
    const ev = play(m, (e) => e.some((x) => x.k === "goal"), 60);
    expect(ev.find((x) => x.k === "goal")).toMatchObject({ team: 0 });
    expect(m.score).toEqual([1, 0]);
    expect(m.goals[0]!.own).toBe(false);
    expect(m.phase).toBe("goal");
    expect(m.restart?.team).toBe(1);
  });

  it("marquer contre son camp donne le but à l'adversaire", () => {
    const m = createMatch(settings(), teams, [], 3);
    toPlay(m);
    const end = attackDir(m, 0);
    setBall(m, end * (HALF_L - 1), 1, 0, end * 25, 0, 0, 12);
    play(m, (e) => e.some((x) => x.k === "goal"), 60);
    expect(m.score).toEqual([1, 0]);
    expect(m.goals[0]!.own).toBe(true);
  });

  it("une frappe repoussée dans son but reste le but du tireur", () => {
    const m = createMatch(settings(), teams, [], 3);
    toPlay(m);
    const end = attackDir(m, 0);
    const shooter = m.players.find((p) => p.team === 0 && p.role === "ST")!;
    const keeper = m.players.find((p) => p.team === 1 && p.role === "GK")!;
    setBall(m, end * (HALF_L - 1), 1, 0, end * 25, 0, 0, keeper.i);
    m.shotBy = shooter.i;
    m.shotAt = m.t;
    play(m, (e) => e.some((x) => x.k === "goal"), 60);
    expect(m.score).toEqual([1, 0]);
    expect(m.goals[0]).toMatchObject({ own: false, scorer: shooter.name });
  });

  it("en touche, le ballon revient à l'équipe qui ne l'a pas sorti", () => {
    const m = createMatch(settings(), teams, [], 4);
    toPlay(m);
    setBall(m, 0, BALL_R, HALF_W - 0.5, 0, 0, 9, 3);
    const ev = play(m, (e) => e.some((x) => x.k === "restart"), 60);
    expect(ev.find((x) => x.k === "restart")).toMatchObject({ kind: "throw", team: 1 });
  });

  it("corner ou six mètres, selon qui a touché le ballon en dernier", () => {
    const corner = createMatch(settings(), teams, [], 5);
    toPlay(corner);
    const end = attackDir(corner, 0);
    setBall(corner, end * (HALF_L - 0.5), BALL_R, 12, end * 8, 0, 0, 15);
    expect(play(corner, (e) => e.some((x) => x.k === "restart"), 60).find((x) => x.k === "restart")).toMatchObject({
      kind: "corner",
      team: 0,
    });

    const six = createMatch(settings(), teams, [], 5);
    toPlay(six);
    setBall(six, end * (HALF_L - 0.5), BALL_R, 12, end * 8, 0, 0, 5);
    expect(play(six, (e) => e.some((x) => x.k === "restart"), 60).find((x) => x.k === "restart")).toMatchObject({
      kind: "goalkick",
      team: 1,
    });
  });

  it("les équipes changent de côté à la mi-temps", () => {
    const m = createMatch(settings(), teams, [], 8);
    const before = attackDir(m, 0);
    toPlay(m);
    m.clock = 45 * 60 - 0.01;
    m.ball.x = 0;
    for (let i = 0; i < 400 && m.period === 1; i++) stepMatch(m);
    expect(m.period).toBe(2);
    expect(attackDir(m, 0)).toBe(-before);
  });

  it("les tirs au but désignent un vainqueur", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const m = createMatch(settings({ draw: "penalties" }), teams, [], seed);
      toPlay(m);
      m.period = 2;
      m.clock = 90 * 60 - 0.01;
      m.ball.x = 0;
      m.score = [1, 1];
      for (let i = 0; i < 30000 && m.phase !== "over"; i++) stepMatch(m);
      expect(m.phase).toBe("over");
      expect(m.shootout).not.toBeNull();
      expect([0, 1]).toContain(m.winner);
      const [a, b] = m.shootout!.kicks;
      expect(Math.abs(a.length - b.length)).toBeLessThanOrEqual(1);
      expect(a.length).toBeGreaterThanOrEqual(3);
      // En mort subite, l'autre équipe a toujours droit à sa réponse
      if (a.length > 5) expect(b.length).toBe(a.length);
    }
  });

  it("un penalty est marqué le plus souvent, mais pas toujours", () => {
    let kicks = 0;
    let scored = 0;
    for (let seed = 1; seed <= 14; seed++) {
      const m = createMatch(settings({ draw: "penalties" }), teams, [], seed);
      toPlay(m);
      m.period = 2;
      m.clock = 90 * 60 - 0.01;
      m.ball.x = 0;
      m.score = [1, 1];
      for (let i = 0; i < 30000 && m.phase !== "over"; i++) {
        for (const e of stepMatch(m)) {
          if (e.k !== "penalty") continue;
          kicks++;
          if (e.scored) scored++;
        }
      }
    }
    expect(kicks).toBeGreaterThan(100);
    expect(scored / kicks).toBeGreaterThan(0.6);
    expect(scored / kicks).toBeLessThan(0.88);
  });

  it("au penalty, chacun se place comme dans un vrai match : hors de la surface et de l'arc, tourné vers le but", () => {
    for (const side of [11, 7, 5] as const) {
      const m = createMatch(settings({ side }), teams, [], 12 + side);
      toPlay(m);
      // Un tacle glissé par derrière dans la surface
      const dir = attackDir(m, 0);
      const victim = m.players.find((p) => p.team === 0 && p.role !== "GK")!;
      const foul = m.players.find((p) => p.team === 1 && p.role !== "GK")!;
      Object.assign(victim, { x: dir * 44, z: 3, h: dir > 0 ? 0 : Math.PI, act: "none" });
      Object.assign(foul, { x: dir * 43.4, z: 3, act: "slide", actT: 0.2, dirX: dir, dirZ: 0, lockedUntil: 0 });
      m.owner = victim.i;
      Object.assign(m.ball, { x: dir * 49, z: 3 });
      let foulEv: MatchEvent | undefined;
      for (let i = 0; i < 10 && !foulEv; i++) foulEv = stepMatch(m).find((e) => e.k === "foul");
      expect(foulEv).toMatchObject({ k: "foul", penalty: true });
      // On sait ce qui a été sifflé : un tacle glissé par derrière (ou, seul devant le but, le dernier défenseur)
      expect(["derriere", "dernier"]).toContain(foulEv?.k === "foul" ? foulEv.how : undefined);
      for (let i = 0; i < 400 && !m.restart?.ready; i++) stepMatch(m);
      expect(m.restart).toMatchObject({ kind: "penalty", ready: true });
      const spotX = dir * (HALF_L - 11);
      const others = m.players.filter((p) => !p.off && p.role !== "GK" && p.i !== m.restart!.taker);
      for (const p of others) {
        expect(Math.abs(p.x) < HALF_L - 16.5 || Math.abs(p.z) > 20.16 || p.x * dir < 0).toBe(true);
        expect(Math.hypot(p.x - spotX, p.z)).toBeGreaterThan(9.1);
        // Tourné vers le point de penalty
        const look = Math.cos(p.h) * (spotX - p.x) + Math.sin(p.h) * -p.z;
        expect(look).toBeGreaterThan(0);
      }
      // Des deux équipes, au bord de la surface pour suivre la frappe
      for (const team of [0, 1]) {
        const ready = others.filter((p) => p.team === team && Math.abs(p.x * dir - (HALF_L - 16.5)) < 3);
        expect(ready.length).toBeGreaterThanOrEqual(side === 5 ? 2 : 3);
      }
    }
  });

  it("une équipe garde toujours assez de joueurs, même avec beaucoup de cartons", () => {
    const m = createMatch(settings({ side: 5 }), teams, [], 4);
    toPlay(m);
    // Des fautes de dernier défenseur à répétition : rouge à chaque fois, tant qu'il en reste assez
    let reds = 0;
    for (let k = 0; k < 6; k++) {
      const dir = attackDir(m, 0);
      const left = m.players.filter((p) => p.team === 1 && !p.off && p.role !== "GK");
      const foul = left[0]!;
      const victim = m.players.find((p) => p.team === 0 && p.role !== "GK" && !p.off)!;
      m.phase = "play";
      m.restart = null;
      victim.x = dir * 30;
      victim.z = 0;
      victim.h = dir > 0 ? 0 : Math.PI;
      victim.act = "none";
      for (const p of left) if (p !== foul) p.x = victim.x - dir * 12;
      foul.x = victim.x - dir * 0.6;
      foul.z = 0;
      foul.act = "slide";
      foul.actT = 0.2;
      foul.dirX = dir;
      foul.dirZ = 0;
      foul.lockedUntil = 0;
      m.owner = victim.i;
      m.ball.x = dir * 45;
      m.ball.z = 0;
      for (const e of stepMatch(m)) if (e.k === "card" && e.red) reds++;
    }
    expect(reds).toBe(2);
    expect(m.players.filter((p) => p.team === 1 && !p.off).length).toBe(3);
    // Et le match continue sans accroc jusqu'au bout
    for (let i = 0; i < 20000 && m.phase !== "over"; i++) stepMatch(m);
    expect(m.phase).toBe("over");
  });

  it("après un match nul avec prolongations, on joue jusqu'à 120 minutes", () => {
    const m = createMatch(settings({ draw: "extra" }), teams, [], 9);
    toPlay(m);
    m.period = 2;
    m.clock = 90 * 60 - 0.01;
    m.ball.x = 0;
    m.score = [0, 0];
    let saw3 = false;
    for (let i = 0; i < 40000 && m.phase !== "over"; i++) {
      stepMatch(m);
      if (m.period === 3) saw3 = true;
    }
    expect(saw3).toBe(true);
    expect(m.clock).toBeGreaterThanOrEqual(105 * 60);
  });
});

describe("les commandes", () => {
  const human = (team: Team = 0) => createMatch(settings(), teams, [{ id: "moi", team }], 21);

  it("l'humain dirige un joueur de champ", () => {
    const m = human();
    const h = m.humans[0]!;
    expect(h.active).toBeGreaterThanOrEqual(0);
    expect(m.players[h.active]!.role).not.toBe("GK");
    expect(m.players[h.active]!.human).toBe("moi");
  });

  it("son joueur va où on lui dit", () => {
    const m = human();
    toPlay(m);
    // Personne ne touche le ballon pendant l'essai : l'humain garde le même joueur
    setBall(m, 0, BALL_R, 0, 0, 0, 0, 2);
    for (const q of m.players) q.lockedUntil = m.t + 10;
    const p = m.players[m.humans[0]!.active]!;
    p.x = 20;
    p.z = 0;
    setInput(m, "moi", 0, 1, false, false);
    for (let i = 0; i < 30; i++) stepMatch(m);
    expect(m.players[m.humans[0]!.active]).toBe(p);
    expect(p.z).toBeGreaterThan(1);
  });

  it("il donne le coup d'envoi, puis passe le ballon", () => {
    const m = human();
    for (let i = 0; i < 100 && !m.restart?.ready; i++) stepMatch(m);
    const h = m.humans[0]!;
    expect(m.restart!.taker).toBe(h.active);
    pushAction(m, "moi", "pass", 0.4, -1, 0);
    for (let i = 0; i < 30 && m.phase !== "play"; i++) stepMatch(m);
    expect(m.phase).toBe("play");
    expect(m.stats[0].passes).toBe(1);
  });

  /** Un joueur humain, le ballon au pied, un coéquipier à une distance donnée, personne autour */
  function duo(gap: number) {
    const m = human();
    toPlay(m);
    const h = m.humans[0]!;
    const p = m.players[h.active]!;
    const q = m.players.find((o) => o.team === 0 && o.i !== p.i && o.role !== "GK")!;
    for (const o of m.players) {
      o.x = o.team === 0 ? -20 : 30;
      o.z = -30 + o.i * 2.5;
      o.vx = o.vz = 0;
      o.tx = o.x;
      o.tz = o.z;
      o.act = "none";
    }
    p.x = 0;
    p.z = 0;
    p.h = 0;
    q.x = gap;
    q.z = 6;
    m.owner = p.i;
    m.lastTouch = p.i;
    m.pass = null;
    p.order = null;
    p.lockedUntil = 0;
    return { m, h, p, q };
  }

  it("une passe arrive au receveur même si la touche de direction reste enfoncée", () => {
    const { m, h, q } = duo(20);
    setInput(m, "moi", -1, 0, false, false);
    pushAction(m, "moi", "pass", 0.5, 1, 0.3, q.i);
    for (let i = 0; i < 90 && m.owner !== q.i; i++) stepMatch(m);
    expect(m.owner).toBe(q.i);
    expect(h.active).toBe(q.i);
  });

  it("le ballon va au coéquipier désigné à l'écran, pas à celui qui est dans l'axe", () => {
    const { m, q } = duo(14);
    const autre = m.players.find((o) => o.team === 0 && o.i !== q.i && o.human === null && o.role !== "GK")!;
    autre.x = 18;
    autre.z = -2;
    pushAction(m, "moi", "pass", 0.5, 1, -0.1, q.i);
    stepMatch(m);
    stepMatch(m);
    expect(m.pass?.to).toBe(q.i);
  });

  it("le joueur retrouve ses touches au contrôle", () => {
    const { m, q } = duo(14);
    setInput(m, "moi", 0, 1, false, false);
    pushAction(m, "moi", "pass", 0.5, 1, 0.3, q.i);
    for (let i = 0; i < 90 && m.owner !== q.i; i++) stepMatch(m);
    expect(m.owner).toBe(q.i);
    const z = q.z;
    for (let i = 0; i < 15; i++) stepMatch(m);
    expect(q.z).toBeGreaterThan(z + 1.5);
  });

  it("le crochet donne un coup d'accélération, et il faut attendre avant d'en refaire un", () => {
    const { m, p } = duo(14);
    setInput(m, "moi", 1, 0, false, false);
    for (let i = 0; i < 15; i++) stepMatch(m);
    const normal = Math.hypot(p.vx, p.vz);
    pushAction(m, "moi", "skill", 0, 1, 0);
    for (let i = 0; i < 6; i++) stepMatch(m);
    expect(Math.hypot(p.vx, p.vz)).toBeGreaterThan(normal * 1.25);
    const ready = p.burstReady;
    for (let i = 0; i < 15; i++) stepMatch(m);
    pushAction(m, "moi", "skill", 0, 1, 0);
    stepMatch(m);
    expect(p.burstReady).toBe(ready);
  });

  it("un joueur lancé change de direction sans traîner", () => {
    const { m, p } = duo(14);
    setInput(m, "moi", 1, 0, true, false);
    for (let i = 0; i < 20; i++) stepMatch(m);
    setInput(m, "moi", 0, 1, true, false);
    for (let i = 0; i < 12; i++) stepMatch(m);
    // En 0,4 seconde, il court franchement dans la nouvelle direction
    expect(p.vz).toBeGreaterThan(7);
    expect(Math.abs(p.vx)).toBeLessThan(2);
  });

  it("une action adverse ne fait rien à un joueur qui n'a pas le ballon, et changer de joueur en donne un autre", () => {
    const m = human();
    toPlay(m);
    const h = m.humans[0]!;
    const before = h.active;
    m.owner = -1;
    pushAction(m, "moi", "switch", 0, 0, 0);
    stepMatch(m);
    expect(h.active).not.toBe(before);
    expect(m.players[h.active]!.team).toBe(0);
  });

  it("une frappe fait partir le ballon vers le but adverse", () => {
    const m = human();
    toPlay(m);
    const h = m.humans[0]!;
    const p = m.players[h.active]!;
    const end = attackDir(m, 0);
    p.x = end * 34;
    p.z = 0;
    p.vx = p.vz = 0;
    m.owner = p.i;
    m.lastTouch = p.i;
    pushAction(m, "moi", "shot", 0.7, 0, 0);
    const ev = play(m, (e) => e.some((x) => x.k === "shot"), 30);
    expect(ev.some((x) => x.k === "shot")).toBe(true);
    expect(m.ball.vx * end).toBeGreaterThan(10);
    expect(m.stats[0].shots).toBe(1);
  });
});

describe("le changement de joueur", () => {
  it("quand l'adversaire prend le ballon, l'humain reprend un joueur nettement mieux placé", () => {
    const m = createMatch(settings(), teams, [{ id: "moi", team: 0 }], 31);
    toPlay(m);
    const h = m.humans[0]!;
    const end = attackDir(m, 0);
    const far = m.players[h.active]!;
    far.x = end * 45;
    far.z = 30;
    // Un adversaire seul, au milieu du terrain, sur un ballon arrêté à ses pieds
    const foe = m.players.find((p) => p.team === 1 && p.role !== "GK")!;
    const near = m.players.find((p) => p.team === 0 && p.role !== "GK" && p.i !== far.i)!;
    for (const p of m.players) {
      if (p !== foe && p !== near && p !== far && p.role !== "GK") p.x = -end * 40;
      p.lockedUntil = m.t + 3;
    }
    foe.x = 0;
    foe.z = 0;
    foe.lockedUntil = 0;
    near.x = -end * 3;
    near.z = 2;
    Object.assign(m.ball, { x: 0, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0 });
    m.owner = -1;
    m.lastTouch = far.i;
    m.pass = null;
    play(m, () => m.owner === foe.i, 30);
    expect(m.owner).toBe(foe.i);
    expect(h.active).toBe(near.i);
  });

  it("après un six mètres, l'humain ne reste pas sur son gardien", () => {
    const m = createMatch(settings(), teams, [{ id: "moi", team: 0 }], 32);
    toPlay(m);
    const end = attackDir(m, 1);
    setBall(m, end * (HALF_L - 0.5), BALL_R, 12, end * 8, 0, 0, 13);
    play(m, (e) => e.some((x) => x.k === "restart"), 60);
    expect(m.restart).toMatchObject({ kind: "goalkick", team: 0 });
    for (let i = 0; i < 120 && !m.restart?.ready; i++) stepMatch(m);
    const h = m.humans[0]!;
    expect(m.players[h.active]!.role).toBe("GK");
    pushAction(m, "moi", "clear", 0.7, attackDir(m, 0), 0);
    for (let i = 0; i < 30 && m.phase !== "play"; i++) stepMatch(m);
    expect(m.phase).toBe("play");
    expect(m.players[h.active]!.role).not.toBe("GK");
  });
});

describe("le joueur d'un humain qui ne touche plus à rien", () => {
  /** L'adversaire part à l'attaque, ballon au pied, vers le but de l'humain ; rend le joueur dirigé par l'humain */
  function attacked(seed: number) {
    const m = createMatch(settings({ fouls: false, offside: false }), teams, [{ id: "moi", team: 0 }], seed);
    toPlay(m);
    const h = m.humans[0]!;
    const own = -attackDir(m, 0);
    const foe = m.players.find((p) => p.team === 1 && p.role === "ST")!;
    Object.assign(foe, { x: own * 10, z: 4, vx: 0, vz: 0, gotAt: m.t });
    Object.assign(m.ball, { x: foe.x, y: BALL_R, z: foe.z, vx: 0, vy: 0, vz: 0 });
    m.owner = foe.i;
    m.lastTouch = foe.i;
    m.pass = null;
    const me = m.players[h.active]!;
    // Son joueur, loin du jeu et arrêté : l'humain ne le fait plus bouger
    Object.assign(me, { x: -own * 20, z: -20, vx: 0, vz: 0 });
    h.switchAt = m.t;
    // Il vient de lâcher le stick
    setInput(m, "moi", 0, 0, false, false);
    h.inputAt = m.t;
    return { m, h, me };
  }

  it("quand l'adversaire attaque, son joueur défend tout seul au bout d'un instant", () => {
    let defended = 0;
    for (const seed of [5, 9, 13, 21]) {
      const { m, me } = attacked(seed);
      const x0 = me.x;
      const z0 = me.z;
      // Avant le délai, il ne bouge pas : c'est encore à l'humain
      for (let i = 0; i < 30; i++) stepMatch(m);
      expect(Math.hypot(me.x - x0, me.z - z0)).toBeLessThan(0.3);
      for (let i = 0; i < 90 && m.phase === "play"; i++) stepMatch(m);
      if (Math.hypot(me.x - x0, me.z - z0) > 4) defended++;
    }
    expect(defended).toBe(4);
  });

  it("il reprend la main dès qu'il touche au stick", () => {
    const { m, me } = attacked(7);
    for (let i = 0; i < 90; i++) stepMatch(m);
    // Il fait courir son joueur vers la ligne de touche : le joueur y va, et plus là où l'ordinateur l'emmenait
    const toward = me.z > 0 ? -1 : 1;
    for (let i = 0; i < 20; i++) {
      setInput(m, "moi", 0, toward, false, false);
      stepMatch(m);
    }
    expect(Math.sign(me.vz)).toBe(toward);
    expect(Math.abs(me.vz)).toBeGreaterThan(Math.abs(me.vx) * 2);
  });
});

describe("les remises en jeu", () => {
  it("à l'engagement et sur un coup franc, l'adversaire reste à 9 m 15 du ballon", () => {
    const m = createMatch(settings(), teams, [{ id: "moi", team: 1 }], 21);
    for (let i = 0; i < 400 && !m.restart?.ready; i++) stepMatch(m);
    // L'humain de l'équipe qui n'engage pas fonce vers le ballon : il s'arrête au bord du rond
    const h = m.humans[0]!;
    for (let i = 0; i < 60 && m.phase === "kickoff"; i++) {
      const p = m.players[h.active]!;
      setInput(m, "moi", -p.x, -p.z, true, false);
      stepMatch(m);
      if (m.phase !== "kickoff") break;
      for (const q of m.players) if (q.team === 1 && !q.off) expect(Math.hypot(q.x, q.z)).toBeGreaterThan(9);
    }
  });

  it("un gardien qui tient le ballon ne se le fait pas prendre", () => {
    const m = createMatch(settings(), teams, [{ id: "moi", team: 0 }], 5);
    toPlay(m);
    const end = attackDir(m, 0);
    const gk = m.players.find((p) => p.team === 1 && p.role === "GK")!;
    const me = m.players[m.humans[0]!.active]!;
    gk.x = end * (HALF_L - 6);
    gk.z = 0;
    gk.act = "hold";
    gk.thinkAt = m.t + 5;
    m.owner = gk.i;
    m.lastTouch = gk.i;
    me.x = gk.x - end * 1;
    me.z = 0;
    for (let k = 0; k < 10; k++) {
      pushAction(m, "moi", "tackle", 1, 0, 0);
      for (let i = 0; i < 12; i++) stepMatch(m);
      expect(m.owner).toBe(gk.i);
    }
  });
});

describe("son gardien qui capte le ballon", () => {
  /** Une frappe adverse molle droit sur le gardien de l'humain, jusqu'à ce qu'il la capte dans les mains */
  function caught(seed: number) {
    for (let s = seed; s < seed + 40; s++) {
      const m = createMatch(settings({ offside: false, fouls: false }), teams, [{ id: "moi", team: 0 }], s);
      toPlay(m);
      const dir = attackDir(m, 0);
      const gk = m.players.find((p) => p.team === 0 && p.role === "GK")!;
      const foe = m.players.find((p) => p.team === 1 && p.role !== "GK")!;
      setBall(m, -dir * (HALF_L - 14), 0.3, gk.z, -dir * 11, 0, 0, foe.i);
      for (let i = 0; i < 120 && m.owner !== gk.i; i++) stepMatch(m);
      if (m.owner === gk.i && gk.act === "hold") return { m, gk, dir };
    }
    throw new Error("le gardien n'a jamais capté");
  }

  it("l'humain prend son gardien et relance lui-même, puis retrouve le receveur", () => {
    const { m, gk, dir } = caught(3);
    expect(m.humans[0]!.active).toBe(gk.i);
    // Rien ne part tout seul tant qu'il réfléchit
    for (let i = 0; i < 90; i++) stepMatch(m);
    expect(m.owner).toBe(gk.i);
    const mate = m.players
      .filter((p) => p.team === 0 && p.role !== "GK")
      .sort((a, b) => Math.hypot(a.x - gk.x, a.z - gk.z) - Math.hypot(b.x - gk.x, b.z - gk.z))[0]!;
    const d = Math.hypot(mate.x - gk.x, mate.z - gk.z);
    pushAction(m, "moi", "pass", 0.5, (mate.x - gk.x) / d, (mate.z - gk.z) / d, mate.i);
    for (let i = 0; i < 30 && m.owner === gk.i; i++) stepMatch(m);
    expect(m.owner).not.toBe(gk.i);
    expect(m.pass?.to).toBe(mate.i);
    expect(m.humans[0]!.active).toBe(mate.i);
    expect(Math.sign(m.ball.vx) === dir || Math.abs(m.ball.vz) > Math.abs(m.ball.vx)).toBe(true);
  });

  it("sa frappe est un dégagement vers l'avant, même la touche tournée vers son but", () => {
    const { m, gk, dir } = caught(5);
    for (let i = 0; i < 20; i++) stepMatch(m);
    pushAction(m, "moi", "shot", 0.8, -dir, 0);
    for (let i = 0; i < 30 && m.owner === gk.i; i++) stepMatch(m);
    expect(m.owner).toBe(-1);
    expect(m.ball.vx * dir).toBeGreaterThan(10);
    expect(m.players[m.humans[0]!.active]!.role).not.toBe("GK");
  });

  it("son dégagement part où il le vise, plus ou moins loin selon la charge, et retombe sur le terrain", () => {
    /** Où le ballon s'arrête (ou sort) après un dégagement visé dans cette direction, à cette puissance */
    const clear = (seed: number, mx: number, mz: number, power: number) => {
      const { m, gk, dir } = caught(seed);
      for (let i = 0; i < 20; i++) stepMatch(m);
      pushAction(m, "moi", "shot", power, mx * dir, mz);
      for (let i = 0; i < 30 && m.owner === gk.i; i++) stepMatch(m);
      expect(m.owner).toBe(-1);
      // Personne ne le touche : on regarde où il finit tout seul
      const b = { ...m.ball };
      let out = false;
      let land: [number, number] | null = null;
      for (let t = 0; t < 8; t += DT) {
        stepBall(b, DT);
        if (!land && b.y <= BALL_R + 0.01 && b.vy <= 0) land = [b.x, b.z];
        if (Math.abs(b.x) > HALF_L || Math.abs(b.z) > HALF_W) out = true;
      }
      return { dir, x0: gk.x, land: land!, out };
    };
    for (const seed of [5, 9]) {
      // Plein axe, à fond : loin devant, sur le terrain
      const far = clear(seed, 1, 0, 1);
      expect(far.out).toBe(false);
      expect((far.land[0] - far.x0) * far.dir).toBeGreaterThan(45);
      // Une petite charge : moins loin
      const short = clear(seed, 1, 0, 0.1);
      expect(short.out).toBe(false);
      expect((short.land[0] - short.x0) * short.dir).toBeLessThan((far.land[0] - far.x0) * far.dir - 15);
      // Vers le haut ou vers le bas de l'écran : de son côté, et pas toujours au même endroit
      const up = clear(seed, 0.6, -0.8, 1);
      const down = clear(seed, 0.6, 0.8, 1);
      expect(up.out).toBe(false);
      expect(down.out).toBe(false);
      expect(up.land[1]).toBeLessThan(-8);
      expect(down.land[1]).toBeGreaterThan(8);
      // Tout à fait de côté (la touche) : il reste un peu d'avant, et le ballon ne sort pas
      const side = clear(seed, 0, -1, 1);
      expect(side.out).toBe(false);
      expect(side.land[1]).toBeLessThan(up.land[1] + 12);
    }
  });

  it("s'il ne fait rien, l'ordinateur relance à sa place au bout de quelques secondes", () => {
    const { m, gk } = caught(7);
    for (let i = 0; i < Math.round(4 / DT) && m.owner === gk.i; i++) stepMatch(m);
    expect(m.owner).toBe(gk.i);
    for (let i = 0; i < Math.round(4 / DT) && m.owner === gk.i; i++) stepMatch(m);
    expect(m.owner).not.toBe(gk.i);
    expect(m.players[m.humans[0]!.active]!.role).not.toBe("GK");
  });

  it("un attaquant collé au gardien ne lui vole pas sa relance", () => {
    let lost = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const m = createMatch(settings({ offside: false }), teams, [], seed);
      toPlay(m);
      const dir = attackDir(m, 0);
      const gk = m.players.find((p) => p.team === 0 && p.role === "GK")!;
      const foe = m.players.find((p) => p.team === 1 && p.role === "ST")!;
      gk.x = -dir * (HALF_L - 0.5);
      gk.z = 1;
      foe.x = gk.x + dir;
      foe.z = 1.4;
      Object.assign(m.ball, { vx: 0, vy: 0, vz: 0 });
      m.owner = gk.i;
      m.lastTouch = gk.i;
      m.pass = null;
      gk.act = "hold";
      gk.gotAt = m.t;
      gk.thinkAt = m.t + 1.5;
      for (let i = 0; i < 240; i++) {
        stepMatch(m);
        if (m.owner >= 0 && m.players[m.owner]!.team === 1) {
          lost++;
          break;
        }
        if (m.owner >= 0 && m.owner !== gk.i) break;
      }
    }
    expect(lost).toBeLessThanOrEqual(1);
  });
});

describe("les gestes ne vont qu'au joueur pour qui on les a faits", () => {
  /** Le ballon libre à côté d'un défenseur de l'ordinateur ; l'humain dirige un autre joueur, touche vers son propre but */
  function looseBall() {
    const m = createMatch(settings(), teams, [{ id: "moi", team: 0 }], 21);
    toPlay(m);
    const dir = attackDir(m, 0);
    const h = m.humans[0]!;
    const me = m.players[h.active]!;
    const mate = m.players.find((o) => o.team === 0 && o.i !== me.i && o.role === "CB")!;
    for (const o of m.players) {
      if (o.role !== "GK") {
        o.x = o.team === 0 ? 30 * dir : 40 * dir;
        o.z = -30 + o.i * 2.5;
      }
      o.vx = o.vz = 0;
      o.tx = o.x;
      o.tz = o.z;
      o.lockedUntil = 0;
    }
    me.x = -10 * dir;
    me.z = 4;
    mate.x = -20 * dir;
    mate.z = 0;
    Object.assign(m.ball, { x: -19 * dir, y: 0.16, z: 0.5, vx: 0, vy: 0, vz: 0 });
    m.owner = -1;
    m.lastTouch = m.players.find((o) => o.team === 1)!.i;
    m.pass = null;
    setInput(m, "moi", -dir, 0, false, false);
    return { m, h, mate, dir };
  }

  it("un coéquipier qui ramasse le ballon ne rejoue pas la passe demandée pour un autre", () => {
    const { m, h, mate } = looseBall();
    pushAction(m, "moi", "pass", 1, -attackDir(m, 0), 0, -1);
    let kicked = false;
    for (let i = 0; i < 30; i++) for (const e of stepMatch(m)) if (e.k === "kick" && e.p === mate.i) kicked = true;
    expect(m.owner).toBe(mate.i);
    expect(h.active).toBe(mate.i);
    expect(kicked).toBe(false);
  });

  it("le nouveau joueur ne file pas tout de suite dans la direction tenue pour l'ancien", () => {
    const { m, h, mate, dir } = looseBall();
    for (let i = 0; i < 12 && h.active !== mate.i; i++) stepMatch(m);
    expect(h.active).toBe(mate.i);
    const x0 = mate.x;
    for (let i = 0; i < 9; i++) stepMatch(m);
    expect((x0 - mate.x) * dir).toBeLessThan(0.8);
    // Une fois la direction changée, elle vaut pour lui
    setInput(m, "moi", 0, 1, false, false);
    const z0 = mate.z;
    for (let i = 0; i < 15; i++) stepMatch(m);
    expect(mate.z - z0).toBeGreaterThan(1);
  });
});

describe("le gardien", () => {
  /** Un humain seul face au gardien, à `dist` mètres du but, frappe en visant `az` (1 : le coin) ; rend vrai s'il marque */
  function duel(seed: number, dist: number, az: number): boolean {
    const m = createMatch(settings({ offside: false, fouls: false }), teams, [{ id: "moi", team: 0 }], seed);
    toPlay(m);
    const dir = attackDir(m, 0);
    const me = m.players[m.humans[0]!.active]!;
    for (const p of m.players) {
      if (p === me || (p.team === 1 && p.role === "GK")) continue;
      p.x = -dir * 30 + (p.i % 5);
      p.z = (p.i % 7) * 4 - 12;
      p.vx = p.vz = 0;
    }
    me.x = dir * (HALF_L - dist);
    me.z = 0;
    me.h = dir > 0 ? 0 : Math.PI;
    m.owner = me.i;
    m.lastTouch = me.i;
    me.gotAt = m.t;
    for (let i = 0; i < 45; i++) stepMatch(m);
    pushAction(m, "moi", "shot", 0.7, 0, az);
    return play(m, (e) => e.some((x) => x.k === "goal"), 150).length > 0;
  }

  it("une frappe placée dans le coin a ses chances ; une frappe sur le gardien est arrêtée", () => {
    let corner = 0;
    let central = 0;
    const N = 24;
    for (let s = 1; s <= N; s++) {
      if (duel(s * 7 + 1, 16, s % 2 ? 1 : -1)) corner++;
      if (duel(s * 7 + 1, 16, s % 2 ? 0.3 : -0.3)) central++;
    }
    expect(corner / N).toBeGreaterThan(0.25);
    expect(corner / N).toBeLessThan(0.85);
    expect(central / N).toBeLessThan(0.3);
  });
});

describe("le gardien face à la frappe et à l'attaquant", () => {
  it("une frappe puissante droit sur lui ne lui passe pas à travers", () => {
    let stopped = 0;
    const N = 30;
    for (let s = 1; s <= N; s++) {
      const m = createMatch(settings({ offside: false, fouls: false }), teams, [], s * 13);
      toPlay(m);
      const gk = m.players.find((p) => p.team === 1 && p.role === "GK")!;
      const own = -attackDir(m, 1);
      const shooter = m.players.find((p) => p.team === 0 && p.role === "ST")!;
      setBall(m, own * (HALF_L - 14), 0.4, 0, own * 27, 1.2, 0, shooter.i);
      gk.x = own * (HALF_L - 1.5);
      gk.z = 0;
      gk.lockedUntil = 0;
      m.shotAt = m.t;
      m.shotBy = shooter.i;
      const ev = play(m, (e) => e.some((x) => x.k === "goal" || x.k === "save"), 90);
      if (ev.some((x) => x.k === "save")) stopped++;
    }
    expect(stopped / N).toBeGreaterThan(0.9);
  });

  it("il sort au-devant d'un attaquant seul, au lieu de reculer dans son but, et se jette dans ses pieds", () => {
    let dived = 0;
    let backedIn = 0;
    const N = 16;
    for (let s = 1; s <= N; s++) {
      // Un humain fonce droit au but, balle au pied, sans tirer
      const m = createMatch(settings({ offside: false, fouls: false }), teams, [{ id: "moi", team: 0 }], s * 31);
      toPlay(m);
      const dir = attackDir(m, 0);
      const me = m.players[m.humans[0]!.active]!;
      const gk = m.players.find((p) => p.team === 1 && p.role === "GK")!;
      for (const p of m.players) {
        if (p === me || p === gk) continue;
        p.x = -dir * 30 + (p.i % 5);
        p.z = (p.i % 7) * 4 - 12;
      }
      me.x = dir * (HALF_L - 22);
      me.z = 2;
      me.h = dir > 0 ? 0 : Math.PI;
      m.owner = me.i;
      m.lastTouch = me.i;
      let min = Infinity;
      for (let i = 0; i < 150 && m.owner === me.i && m.phase === "play"; i++) {
        setInput(m, "moi", dir, -me.z * 0.05, false, false);
        stepMatch(m);
        if (gk.act === "dive") {
          dived++;
          break;
        }
        // À quelle distance de sa ligne il attend l'attaquant, une fois celui-ci dans la surface
        if (Math.abs(me.x) > HALF_L - 16) min = Math.min(min, Math.abs(dir * HALF_L - gk.x));
      }
      if (min < 1) backedIn++;
    }
    expect(dived).toBeGreaterThan(N * 0.6);
    expect(backedIn).toBeLessThan(N * 0.2);
  });
});

describe("les arrêts de jeu se préparent sous nos yeux", () => {
  it("sur une touche, personne ne se téléporte : le tireur va chercher le ballon", () => {
    const m = createMatch(settings(), teams, [], 4);
    toPlay(m);
    setBall(m, 10, BALL_R, HALF_W - 0.5, 0, 0, 9, 3);
    play(m, (e) => e.some((x) => x.k === "restart"), 60);
    expect(m.restart?.kind).toBe("throw");
    let prev = m.players.map((p) => [p.x, p.z]);
    const cuts = m.cuts;
    for (let i = 0; i < 300 && m.phase === "restart"; i++) {
      stepMatch(m);
      if (m.cuts !== cuts) break;
      for (const p of m.players) {
        if (p.off) continue;
        expect(Math.hypot(p.x - prev[p.i]![0]!, p.z - prev[p.i]![1]!)).toBeLessThan(0.7);
      }
      prev = m.players.map((p) => [p.x, p.z]);
    }
    expect(m.phase).toBe("play");
  });

  it("une touche ou un six mètres ne part qu'une fois le tireur au ballon ; un humain a alors ses 8 s", () => {
    for (const kind of ["throw", "goalkick"] as const) {
      const m = createMatch(settings(), teams, [{ id: "moi", team: 0 }], 4);
      toPlay(m);
      const dir = attackDir(m, 0);
      const foe = m.players.find((p) => p.team === 1 && p.role !== "GK")!;
      // Le ballon sort, touché en dernier par l'adversaire : en touche, ou sur la ligne de but de l'humain
      if (kind === "throw") setBall(m, 10, BALL_R, HALF_W - 0.5, 0, 0, 9, foe.i);
      else setBall(m, -dir * (HALF_L - 0.5), BALL_R, 12, -dir * 9, 0, 0, foe.i);
      if (kind === "goalkick") {
        // Le gardien de l'humain est loin du point du six mètres : il doit y marcher
        const gk = m.players.find((p) => p.team === 0 && p.role === "GK")!;
        gk.x = -dir * (HALF_L - 2);
        gk.z = -8;
      }
      play(m, (e) => e.some((x) => x.k === "restart"), 60);
      const r = m.restart!;
      expect(r.kind).toBe(kind);
      expect(r.team).toBe(0);
      const taker = m.players[r.taker]!;
      expect(m.humans[0]!.active).toBe(taker.i);
      const toSpot = () => Math.hypot(taker.x - r.x, taker.z - r.z);
      expect(toSpot()).toBeGreaterThan(3);
      let readyAt = -1;
      let kickAt = -1;
      for (let i = 0; i < Math.round(20 / DT) && m.phase === "restart"; i++) {
        const ev = stepMatch(m);
        if (m.restart?.ready && readyAt < 0) {
          readyAt = m.t;
          expect(toSpot(), `${kind} : prête alors que le tireur est encore loin`).toBeLessThan(1);
        }
        if (ev.some((e) => e.k === "kick" && e.p === taker.i)) {
          kickAt = m.t;
          break;
        }
      }
      expect(readyAt).toBeGreaterThan(0);
      expect(kickAt - readyAt, `${kind} : jouée par l'ordinateur avant les 8 s de l'humain`).toBeGreaterThan(7.5);
    }
  });

  it("au coup d'envoi, le tireur est au ballon dès le changement de plan", () => {
    const m = createMatch(settings(), teams, [], 8);
    const taker = m.players[m.restart!.taker]!;
    expect(Math.hypot(taker.x, taker.z)).toBeLessThan(0.3);
  });

  it("après une faute, le jeu s'arrête vraiment avant de reprendre", () => {
    let measured = 0;
    for (let s = 1; s <= 6 && measured < 3; s++) {
      const m = createMatch(settings({ level: 3 }), teams, [], 400 + s);
      let foulAt = -1;
      play(
        m,
        (e) => {
          if (e.some((x) => x.k === "foul")) foulAt = m.t;
          if (foulAt >= 0 && e.some((x) => x.k === "kick")) {
            expect(m.t - foulAt).toBeGreaterThan(2.5);
            measured++;
            return true;
          }
          return false;
        },
        30 * 60 * 8,
      );
    }
    expect(measured).toBeGreaterThan(0);
  });

  it("au coup de sifflet d'une faute, tout le monde s'arrête, humain compris, jusqu'au changement de plan", () => {
    let seen = 0;
    for (let s = 1; s <= 12 && seen < 3; s++) {
      const m = createMatch(settings({ level: 3 }), teams, [{ id: "moi", team: 0 }], 600 + s);
      toPlay(m);
      // L'humain court tout le temps vers le but adverse (et le serveur ne doit plus l'écouter pendant l'arrêt)
      const dir = attackDir(m, 0);
      let foulAt = -1;
      for (let i = 0; i < 30 * 60 * 5 && m.phase !== "over" && foulAt < 0; i++) {
        setInput(m, "moi", dir, 0.3, true, false);
        if (stepMatch(m).some((e) => e.k === "foul")) foulAt = m.t;
      }
      if (foulAt < 0) continue;
      const cuts = m.cuts;
      // Le temps de s'arrêter (quelques pas) : ensuite, plus personne ne bouge, le tireur non plus
      for (let i = 0; i < Math.round(0.8 / DT); i++) {
        setInput(m, "moi", dir, 0.3, true, false);
        stepMatch(m);
      }
      expect(m.restart?.ready).toBe(false);
      let prev = m.players.map((p) => [p.x, p.z] as const);
      for (let i = 0; i < 400 && !m.restart?.ready; i++) {
        setInput(m, "moi", dir, 0.3, true, false);
        stepMatch(m);
        if (m.restart?.ready) break;
        for (const p of m.players) {
          if (p.off || p.act === "down" || p.act === "slide" || p.act === "dive") continue;
          expect(Math.hypot(p.x - prev[p.i]![0], p.z - prev[p.i]![1]), `joueur ${p.i} glisse encore`).toBeLessThan(0.02);
        }
        prev = m.players.map((p) => [p.x, p.z] as const);
      }
      // Le coup franc (ou le penalty) se monte d'un coup, au changement de plan : le tireur est au ballon
      expect(m.restart?.ready).toBe(true);
      expect(m.cuts).toBeGreaterThan(cuts);
      const r = m.restart!;
      const taker = m.players[r.taker]!;
      expect(Math.hypot(taker.x - r.x, taker.z - r.z)).toBeLessThan(1.5);
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("l'exclu quitte le terrain à pied avant de disparaître", () => {
    let reds = 0;
    for (let s = 1; s <= 60 && reds < 2; s++) {
      const m = createMatch(settings(), teams, [], 900 + s);
      toPlay(m);
      // Un défenseur déjà averti tacle par derrière le porteur du ballon, en plein élan
      const p = m.players.find((q) => q.team === 1 && q.role === "CM")!;
      const victim = m.players.find((q) => q.team === 0 && q.role === "ST")!;
      const dir = attackDir(m, 0);
      victim.x = dir * 3;
      victim.z = 0;
      victim.h = dir > 0 ? 0 : Math.PI;
      // Le ballon devant lui : le tacle arrive dans les jambes, pas sur le ballon
      Object.assign(m.ball, { x: dir * 3.7, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0 });
      p.x = victim.x - dir * 0.85;
      p.z = 0.1;
      p.yellow = 1;
      m.owner = victim.i;
      p.act = "slide";
      p.actT = 0.5;
      p.dirX = dir;
      p.dirZ = 0;
      p.lockedUntil = 0;
      const ev = play(m, (e) => e.some((x) => x.k === "card" || x.k === "tackle" || x.k === "foul"), 20);
      if (!ev.some((x) => x.k === "card" && x.red)) continue;
      reds++;
      expect(p.off).toBe(true);
      // On le voit encore marcher vers la touche, puis il disparaît
      const gone = () => p.off && !((p.leaveUntil ?? 0) > m.t);
      expect(gone()).toBe(false);
      const x0 = p.x;
      const z0 = p.z;
      for (let i = 0; i < 30; i++) stepMatch(m);
      expect(Math.hypot(p.x - x0, p.z - z0)).toBeGreaterThan(0.5);
      for (let i = 0; i < 30 * 12 && !gone(); i++) stepMatch(m);
      expect(gone()).toBe(true);
    }
    expect(reds).toBeGreaterThan(0);
  });
});

describe("la fête d'un but", () => {
  it("le ralenti ne se passe que lorsque tous les humains le demandent", () => {
    const m = createMatch(
      settings(),
      teams,
      [
        { id: "a", team: 0 },
        { id: "b", team: 1 },
      ],
      8,
    );
    toPlay(m);
    const end = attackDir(m, 0);
    const st = m.players.find((p) => p.team === 0 && p.role !== "GK")!;
    setBall(m, end * (HALF_L + 0.3), 0.5, 0, end * 10, 0, 0, st.i);
    play(m, (e) => e.some((x) => x.k === "goal"), 20);
    expect(m.phase).toBe("goal");
    const until = m.phaseUntil;
    // Le premier veut passer : on attend l'autre
    for (let i = 0; i < 90; i++) {
      pushAction(m, "a", "skip", 0, 0, 0);
      stepMatch(m);
    }
    expect(m.phase).toBe("goal");
    expect(m.phaseUntil).toBe(until);
    pushAction(m, "b", "skip", 0, 0, 0);
    play(m, () => m.phase !== "goal", 30);
    expect(m.phase).not.toBe("goal");
    expect(m.t).toBeLessThan(until);
  });

  it("personne ne glisse : chacun se fait de la place en marchant, et l'équipe battue rentre au pas", () => {
    let pushed = 0;
    let fastLosers = 0;
    let samples = 0;
    for (const seed of [3, 17, 41]) {
      const m = createMatch(settings(), teams, [], seed);
      toPlay(m);
      // Un but marqué au milieu de toute l'équipe, rassemblée devant le but adverse : la fête la plus serrée possible
      const end = attackDir(m, 0);
      const st = m.players.find((p) => p.team === 0 && p.role === "ST")!;
      for (const p of m.players) if (p.team === 0 && p.role !== "GK") Object.assign(p, { x: end * (HALF_L - 14), z: (p.i % 5) - 2 });
      setBall(m, end * (HALF_L + 0.3), 0.5, 0, end * 10, 0, 0, st.i);
      play(m, (e) => e.some((x) => x.k === "goal"), 20);
      expect(m.phase).toBe("goal");
      const goalAt = m.t;
      while (m.phase === "goal") {
        const before = m.players.map((p) => [p.x, p.z]);
        stepMatch(m);
        if (m.phase !== "goal") break;
        for (const p of m.players) {
          if (p.off) continue;
          samples++;
          const moved = Math.hypot(p.x - before[p.i]![0]!, p.z - before[p.i]![1]!) / DT;
          // Ses jambes sont figées (vitesse sous 0,35 m/s) : s'il bouge, il ne doit presque pas bouger
          if (Math.hypot(p.vx, p.vz) < 0.35 && moved > 1) pushed++;
          // Le temps de freiner sa course, ceux qui viennent d'encaisser rentrent en marchant
          if (m.t - goalAt > 1.5 && p.team === 1 && p.role !== "GK" && Math.hypot(p.vx, p.vz) > 1.6) fastLosers++;
        }
      }
    }
    expect(samples).toBeGreaterThan(1000);
    expect(pushed).toBe(0);
    expect(fastLosers).toBe(0);
  });

  it("le buteur arrive vite à sa place : on a le temps de le voir fêter avant le ralenti", () => {
    for (const [seed, z] of [
      [3, 0],
      [17, -20],
      [41, 15],
    ] as const) {
      const m = createMatch(settings(), teams, [], seed);
      toPlay(m);
      const end = attackDir(m, 0);
      const st = m.players.find((p) => p.team === 0 && p.role === "ST")!;
      // Le buteur au ras de la ligne de but : loin du coin où il va fêter, la course la plus longue
      Object.assign(st, { x: end * (HALF_L - 2), z, vx: 0, vz: 0 });
      setBall(m, end * (HALF_L + 0.3), 0.5, 0, end * 10, 0, 0, st.i);
      play(m, (e) => e.some((x) => x.k === "goal"), 20);
      expect(m.phase).toBe("goal");
      const scorer = m.players[m.celebrant ?? -1]!;
      expect(scorer.i).toBe(st.i);
      const from = { x: scorer.x, z: scorer.z };
      const goalAt = m.t;
      let arrived = Infinity;
      while (m.phase === "goal" && m.t - goalAt < 6) {
        stepMatch(m);
        if (Math.hypot(scorer.vx, scorer.vz) < 0.35 && m.t - goalAt > 0.3) {
          arrived = Math.min(arrived, m.t - goalAt);
        } else arrived = Infinity;
      }
      expect(Math.hypot(scorer.x - from.x, scorer.z - from.z)).toBeLessThan(CELEBRATION_RUN + 0.5);
      // Arrêté avant la fin du plan sur lui (2,4 s au moins, 4,2 au plus)
      expect(arrived).toBeLessThan(3);
    }
  });
});

describe("le hors-jeu", () => {
  it("un attaquant derrière la défense au départ de la passe est signalé, et sifflé s'il touche le ballon", () => {
    const m = createMatch(settings(), teams, [{ id: "moi", team: 0 }], 13);
    toPlay(m);
    const end = attackDir(m, 0);
    const h = m.humans[0]!;
    const passer = m.players[h.active]!;
    const runner = m.players.find((p) => p.team === 0 && p.i !== passer.i && p.role !== "GK")!;
    for (const p of m.players) {
      if (p.team === 1 && p.role !== "GK") {
        // La ligne de défense, loin de la trajectoire de la passe
        p.x = end * 10;
        p.z = (p.i % 2 ? 1 : -1) * (24 + (p.i % 4));
        p.vx = p.vz = 0;
      }
      if (p.team === 0 && p.i !== passer.i && p.i !== runner.i) p.x = -end * 20;
    }
    passer.x = end * 2;
    passer.z = 0;
    passer.h = end > 0 ? 0 : Math.PI;
    runner.x = end * 24;
    runner.z = 0;
    m.owner = passer.i;
    m.lastTouch = passer.i;
    pushAction(m, "moi", "pass", 0.7, end, 0);
    const ev = play(m, (e) => e.some((x) => x.k === "offside") || e.some((x) => x.k === "restart"), 240);
    expect(ev.some((x) => x.k === "offside")).toBe(true);
    expect(m.restart?.team).toBe(1);
  });
});

describe("la passe à son gardien", () => {
  /** L'humain a le ballon dans son camp, à `from` mètres de sa ligne de but ; son gardien est sur sa ligne, personne autour */
  function backPass(seed: number, from: number, side = 0) {
    const m = createMatch(settings(), teams, [{ id: "moi", team: 0 }], seed);
    toPlay(m);
    const dir = attackDir(m, 0);
    const h = m.humans[0]!;
    const p = m.players[h.active]!;
    const gk = m.players.find((o) => o.team === 0 && o.role === "GK")!;
    for (const o of m.players) {
      if (o === p || o === gk) continue;
      o.x = dir * (o.team === 0 ? 5 : 25) + (o.i % 3);
      o.z = -30 + o.i * 2.5;
      o.vx = o.vz = 0;
      o.tx = o.x;
      o.tz = o.z;
    }
    gk.x = -dir * (HALF_L - 3);
    gk.z = 0;
    p.x = -dir * (HALF_L - from);
    p.z = side;
    p.h = dir > 0 ? Math.PI : 0;
    Object.assign(m.ball, { x: p.x, y: BALL_R, z: p.z, vx: 0, vy: 0, vz: 0 });
    m.owner = p.i;
    m.lastTouch = p.i;
    m.pass = null;
    p.order = null;
    p.lockedUntil = 0;
    p.gotAt = m.t;
    return { m, h, p, gk, dir };
  }

  /** Passe à son gardien, désigné à l'écran ; rend les événements jusqu'à ce qu'il ait le ballon (ou que le jeu s'arrête) */
  function passToKeeper(m: Match, p: { x: number; z: number }, gk: { i: number; x: number; z: number }) {
    const d = Math.hypot(gk.x - p.x, gk.z - p.z);
    pushAction(m, "moi", "pass", 0.5, (gk.x - p.x) / d, (gk.z - p.z) / d, gk.i);
    const events: MatchEvent[] = [];
    for (let i = 0; i < 300 && m.owner !== gk.i && m.phase === "play"; i++) events.push(...stepMatch(m));
    return events;
  }

  it("elle lui arrive au pied, de près comme de loin, dans l'axe ou de côté : jamais dans son propre but", () => {
    for (const [from, side] of [
      [15, 0],
      [25, 0],
      [35, 0],
      [28, 14],
      [20, -18],
    ] as const) {
      const { m, gk } = backPass(21, from, side);
      const events = passToKeeper(m, m.players[m.humans[0]!.active]!, gk);
      expect(
        events.some((e) => e.k === "goal"),
        `but contre son camp (${from} m, ${side})`,
      ).toBe(false);
      expect(m.owner, `le gardien n'a pas le ballon (${from} m, ${side})`).toBe(gk.i);
      // Une passe de son coéquipier se joue au pied, pas à la main
      expect(gk.act).not.toBe("hold");
    }
  });

  it("l'écran le désigne quand on le vise : au stick, aux huit directions du clavier, à la souris ; le serveur aussi", () => {
    // À 22° de l'axe : la direction du clavier la plus proche (droit derrière) s'en écarte presque au maximum
    const { m, p, gk, dir } = backPass(21, 25, 9);
    // Un défenseur de côté, à 60° de la direction du gardien
    const cb = m.players.find((o) => o.team === 0 && o.role === "CB" && o !== p)!;
    const toward = Math.atan2(gk.z - p.z, gk.x - p.x);
    cb.x = p.x + Math.cos(toward + Math.PI / 3) * 14;
    cb.z = p.z + Math.sin(toward + Math.PI / 3) * 14;
    const views = m.players.map((o) => ({ x: o.x, z: o.z, h: o.h, team: o.team, off: o.off, keeper: o.role === "GK" }));
    const key = Math.round(toward / (Math.PI / 4)) * (Math.PI / 4);
    expect(Math.abs(key - toward)).toBeGreaterThan(0.35);
    expect(designateReceiver(views, p.i, Math.cos(toward), Math.sin(toward), null, -1)).toBe(gk.i);
    expect(designateReceiver(views, p.i, Math.cos(key), Math.sin(key), null, -1)).toBe(gk.i);
    expect(designateReceiver(views, p.i, 0, 0, [gk.x + 1, gk.z - 1], -1)).toBe(gk.i);
    expect(pickReceiver(m, p, Math.cos(key), Math.sin(key))).toBe(gk.i);
    // Vers le défenseur, ou vers l'avant : pas le gardien
    expect(designateReceiver(views, p.i, cb.x - p.x, cb.z - p.z, null, -1)).toBe(cb.i);
    expect(designateReceiver(views, p.i, dir, 0, null, -1)).not.toBe(gk.i);
    expect(pickReceiver(m, p, dir, 0)).not.toBe(gk.i);
  });

  it("il ne plonge pas sur la passe : elle n'est pas une frappe", () => {
    const { m, h, gk } = backPass(4, 30, 6);
    const d = Math.hypot(gk.x - m.ball.x, gk.z - m.ball.z);
    pushAction(m, "moi", "pass", 1, (gk.x - m.ball.x) / d, (gk.z - m.ball.z) / d, gk.i);
    let dived = false;
    for (let i = 0; i < 300 && m.owner !== gk.i && m.phase === "play"; i++) {
      stepMatch(m);
      if (gk.act === "dive") dived = true;
    }
    expect(dived).toBe(false);
    expect(m.owner).toBe(gk.i);
    expect(h.active).toBe(gk.i);
  });

  it("l'humain prend son gardien et relance lui-même, puis retrouve un joueur de champ", () => {
    const { m, h, gk, dir } = backPass(21, 25);
    passToKeeper(m, m.players[h.active]!, gk);
    expect(m.owner).toBe(gk.i);
    expect(h.active).toBe(gk.i);
    // Il voit son gardien recevoir, puis joue (un clic trop rapide serait pour le joueur d'avant)
    for (let i = 0; i < 30; i++) stepMatch(m);
    expect(m.owner).toBe(gk.i);
    const mate = m.players
      .filter((o) => o.team === 0 && o.role !== "GK")
      .sort((a, b) => Math.hypot(a.x - gk.x, a.z - gk.z) - Math.hypot(b.x - gk.x, b.z - gk.z))[0]!;
    const d = Math.hypot(mate.x - gk.x, mate.z - gk.z);
    pushAction(m, "moi", "pass", 0.6, (mate.x - gk.x) / d, (mate.z - gk.z) / d, mate.i);
    for (let i = 0; i < 30 && m.owner === gk.i; i++) stepMatch(m);
    expect(m.owner).not.toBe(gk.i);
    expect(m.pass?.to).toBe(mate.i);
    expect(m.players[h.active]!.role).not.toBe("GK");
    expect(m.ball.vx * dir).toBeGreaterThan(0);
  });

  it("laissé planté balle au pied, son gardien relance tout seul, sans attendre qu'on le lui prenne", () => {
    const { m, h, gk } = backPass(21, 25);
    passToKeeper(m, m.players[h.active]!, gk);
    expect(m.owner).toBe(gk.i);
    const got = m.t;
    const events: MatchEvent[] = [];
    for (let i = 0; i < Math.round(6 / DT) && m.owner === gk.i; i++) events.push(...stepMatch(m));
    expect(m.owner).not.toBe(gk.i);
    expect(m.t - got).toBeLessThan(5);
    expect(events.some((e) => e.k === "kick" && e.p === gk.i)).toBe(true);
    expect(events.some((e) => e.k === "goal")).toBe(false);
  });
});

describe("les bots et leur gardien", () => {
  /**
   * Un défenseur de l'ordinateur a le ballon à 28 m de son but. `pressed` : deux attaquants sur lui, chacun de ses
   * coéquipiers marqué de près ; sinon, personne à moins de 30 m. Rend ce qu'il fait de son premier ballon.
   */
  function firstDecision(seed: number, pressed: boolean) {
    const m = createMatch(settings({ offside: false }), teams, [], seed);
    toPlay(m);
    const dir = attackDir(m, 0);
    const gk = m.players.find((o) => o.team === 0 && o.role === "GK")!;
    const cb = m.players.find((o) => o.team === 0 && o.role === "CB")!;
    const mates = m.players.filter((o) => o.team === 0 && o !== gk && o !== cb);
    const foes = m.players.filter((o) => o.team === 1 && o.role !== "GK");
    for (const o of m.players) {
      o.vx = o.vz = 0;
      o.act = "none";
      o.order = null;
    }
    gk.x = -dir * (HALF_L - 3);
    gk.z = 0;
    cb.x = -dir * (HALF_L - 28);
    cb.z = 6;
    cb.h = dir > 0 ? Math.PI : 0;
    mates.forEach((o, k) => {
      o.x = dir * (-12 + (k % 4) * 9);
      o.z = -26 + k * 6;
    });
    foes.forEach((o, k) => {
      if (!pressed) {
        o.x = dir * 30;
        o.z = -20 + k * 4;
      } else if (k < 2) {
        o.x = cb.x + dir * 1.7;
        o.z = cb.z + (k ? 1.2 : -1.2);
      } else {
        const t = mates[(k - 2) % mates.length]!;
        o.x = t.x - dir * 0.9;
        o.z = t.z + 0.4;
      }
    });
    for (const o of m.players) [o.tx, o.tz] = [o.x, o.z];
    Object.assign(m.ball, { x: cb.x, y: BALL_R, z: cb.z, vx: 0, vy: 0, vz: 0 });
    m.owner = cb.i;
    m.lastTouch = cb.i;
    m.pass = null;
    cb.gotAt = m.t - 1;
    cb.thinkAt = m.t;
    const events: MatchEvent[] = [];
    let to = -2;
    for (let i = 0; i < Math.round(3 / DT) && m.phase === "play"; i++) {
      const ev = stepMatch(m);
      events.push(...ev);
      if (ev.some((e) => e.k === "kick" && e.p === cb.i)) {
        // (stepMatch a changé la passe : TypeScript la croit encore nulle depuis la mise en place)
        to = (m.pass as Match["pass"])?.to ?? -1;
        break;
      }
      if (m.owner !== cb.i) break;
    }
    // La suite : le gardien reçoit et relance, sans but contre son camp
    for (let i = 0; i < Math.round(6 / DT) && m.phase === "play"; i++) events.push(...stepMatch(m));
    return { to, gk, events };
  }

  it("pressé dans son camp, sans solution devant, un défenseur rejoue sur son gardien, qui relance", () => {
    let back = 0;
    let relaunched = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { to, gk, events } = firstDecision(seed, true);
      if (to === gk.i) {
        back++;
        if (events.some((e) => e.k === "kick" && e.p === gk.i)) relaunched++;
        expect(events.some((e) => e.k === "goal" && e.own)).toBe(false);
      }
    }
    expect(back).toBeGreaterThanOrEqual(4);
    expect(relaunched).toBe(back);
  });

  it("libre, il ne rejoue pas sur son gardien sans raison", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { to, gk } = firstDecision(seed, false);
      expect(to).not.toBe(gk.i);
    }
  });
});

describe("les cartons", () => {
  it("la règle : rouge au dernier défenseur, jaune au tacle par derrière, à l'action prometteuse cassée et au gardien", () => {
    const never = () => 0.99;
    expect(foulCard("dernier", false, never)).toBe("red");
    expect(foulCard("derriere", false, never)).toBe("yellow");
    expect(foulCard("gardien", false, never)).toBe("yellow");
    expect(foulCard("charge", true, never)).toBe("yellow");
    expect(foulCard("glisse", false, never)).toBe(null);
    expect(foulCard("glisse", false, () => 0.1)).toBe("yellow");
  });

  it("un deuxième jaune renvoie la vue du match aussitôt (l'exclusion se voit sans attendre que le joueur soit sorti)", () => {
    const m = createMatch(settings(), teams, [], 3);
    toPlay(m);
    const p = m.players.find((o) => o.team === 0 && o.role === "CB")!;
    p.yellow = 1;
    const before = stateKey(m);
    p.yellow = 2;
    p.off = true;
    p.leaveUntil = m.t + 5;
    expect(stateKey(m)).not.toBe(before);
  });

  /** L'humain arrive en glissant dans le dos d'un adversaire balle au pied, au milieu du terrain */
  function slideFromBehind(seed: number) {
    const m = createMatch(settings({ offside: false }), teams, [{ id: "moi", team: 0 }], seed);
    toPlay(m);
    const me = m.players[m.humans[0]!.active]!;
    const foe = m.players.find((p) => p.team === 1 && p.role !== "GK")!;
    const ahead = attackDir(m, 1);
    for (const o of m.players) {
      if (o === me || o === foe || o.role === "GK") continue;
      o.x = o.team === 0 ? -ahead * 30 : ahead * 30;
      o.z = -30 + o.i * 2.5;
      o.vx = o.vz = 0;
    }
    foe.x = 0;
    foe.z = 0;
    foe.h = ahead > 0 ? 0 : Math.PI;
    foe.vx = foe.vz = 0;
    foe.thinkAt = m.t + 3;
    foe.gotAt = m.t;
    me.x = -ahead * 1.3;
    me.z = 0.2;
    me.h = foe.h;
    Object.assign(m.ball, { x: foe.x + ahead * 0.6, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0 });
    m.owner = foe.i;
    m.lastTouch = foe.i;
    m.pass = null;
    pushAction(m, "moi", "slide", 1, ahead, 0);
    const events: MatchEvent[] = [];
    for (let i = 0; i < 60 && m.phase === "play"; i++) events.push(...stepMatch(m));
    return events;
  }

  it("un tacle glissé par derrière qui fauche l'adversaire est toujours sanctionné d'un jaune", () => {
    let fouls = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const events = slideFromBehind(seed);
      const foul = events.find((e) => e.k === "foul");
      if (!foul || foul.k !== "foul" || foul.how !== "derriere") continue;
      fouls++;
      expect(
        events.some((e) => e.k === "card"),
        `tacle par derrière sans carton (graine ${seed})`,
      ).toBe(true);
    }
    expect(fouls).toBeGreaterThanOrEqual(4);
  });

  it("le gardien qui plonge dans les pieds et fauche l'attaquant : penalty, et un jaune qui ne l'exclut jamais", () => {
    let fouls = 0;
    for (let seed = 1; seed <= 60 && fouls < 3; seed++) {
      const m = createMatch(settings({ offside: false }), teams, [], seed);
      toPlay(m);
      const dir = attackDir(m, 1);
      const gk = m.players.find((p) => p.team === 0 && p.role === "GK")!;
      const st = m.players.find((p) => p.team === 1 && p.role === "ST")!;
      for (const o of m.players) {
        if (o === gk || o === st || o.role === "GK") continue;
        o.x = -dir * 20 + (o.i % 3);
        o.z = -30 + o.i * 2.5;
      }
      // Déjà averti : un deuxième jaune ne l'exclurait pas
      gk.yellow = 1;
      gk.x = dir * (HALF_L - 4);
      gk.z = 0;
      st.x = dir * (HALF_L - 6);
      st.z = 0.3;
      st.h = dir > 0 ? 0 : Math.PI;
      st.thinkAt = m.t + 3;
      Object.assign(m.ball, { x: st.x + dir * 0.6, y: BALL_R, z: 0.3, vx: 0, vy: 0, vz: 0 });
      m.owner = st.i;
      m.lastTouch = st.i;
      m.pass = null;
      const events: MatchEvent[] = [];
      for (let i = 0; i < 40 && m.phase === "play"; i++) events.push(...stepMatch(m));
      const foul = events.find((e) => e.k === "foul");
      if (!foul || foul.k !== "foul" || foul.how !== "gardien") continue;
      fouls++;
      expect(foul.penalty).toBe(true);
      expect(m.restart?.kind).toBe("penalty");
      expect(m.restart?.team).toBe(1);
      expect(events.some((e) => e.k === "card" && e.p === gk.i && !e.red)).toBe(true);
      expect(gk.off).toBe(false);
    }
    expect(fouls).toBeGreaterThanOrEqual(1);
  });
});
