// Les cinématiques de la campagne, jouées dans la vraie cuisine du jeu : le patron (ou Mémé) se tient devant le passe,
// la caméra survole la cuisine puis vient le cadrer pendant qu'il parle, et revient au cadrage du jeu à la fin.
// L'intro (Mémé confie sa roulotte, dans son bistrot) et le grand final (le banquet, avec tous les amis de la route) ont
// leur propre scène. Le texte s'écrit dans une boîte de dialogue (portrait, nom, rôle) ; la voix est un charabia
// expressif qui donne le ton (voice.ts). On passe une réplique d'un toucher, ou tout d'un coup avec « Passer ».

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { ARRIVALS, FINALE, HOSTS, INTRO, MEME, type Host, type Line } from "../../shared/games/toque/campaign.ts";
import { Cell, KITCHENS, walkable, type Kitchen, type KitchenId } from "../../shared/games/toque/kitchens.ts";
import { DEFAULT_LOOK, type ToqueLook } from "../../shared/games/toque/looks.ts";
import type { AvatarConfig } from "../../shared/avatar.ts";
import { headCanvas } from "../bolides/scene/faces.ts";
import { AvatarDrawing } from "../components/Avatar.tsx";
import { unlockAudio } from "../lib/sound.ts";
import { useSession } from "../stores/session.ts";
import { savedLook } from "./LookPicker.tsx";
import { ChefModel } from "./scene/chef.ts";
import { cellCenter } from "./scene/kitchen3d.ts";
import { KitchenScene, TOUCH } from "./scene/KitchenScene.ts";
import { Babble, hashText, moodOf, VOICES, type VoiceId } from "./voice.ts";

const SEEN_KEY = "tq-vu";

function seen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

/** Cette cinématique a déjà été vue sur cet appareil */
export function storySeen(id: string): boolean {
  return seen().has(id);
}

export function markStorySeen(id: string) {
  const s = seen();
  s.add(id);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...s]));
  } catch {
    // le navigateur refuse : on la reverra
  }
}

export const arrivalSeen = (k: KitchenId) => storySeen(`arrivee:${k}`);
export const markArrivalSeen = (k: KitchenId) => markStorySeen(`arrivee:${k}`);

const hostAvatar = (h: Host): AvatarConfig => ({ ...h.look });

/** La voix de chaque patron de la route */
const HOST_VOICE: Record<KitchenId, VoiceId> = {
  bistrot: "meme",
  creperie: "yvon",
  cantine: "lucienne",
  pizzeria: "gino",
  brasserie: "paulette",
  chalet: "firmin",
  train: "hector",
  guinguette: "mado",
  banquet: "meme",
};

/** La tenue des gens de la route (Mémé en tablier fleuri et béret, les patrons dans leur tenue de cuisine) */
function hostLook(h: Host): ToqueLook {
  return h === MEME ? { apron: "fleuri", toque: "beret", knife: "office" } : { apron: "bistrot", toque: "classique", knife: "office" };
}

/** Un personnage de la cinématique, posé dans la cuisine */
interface Actor {
  model: ChefModel;
  role: "host" | "player" | "guest";
  pos: THREE.Vector3;
  /** La direction où il regarde (dans le plan) */
  face: THREE.Vector3;
}

/** La case de sol la plus proche d'un point (repère de la scène), qui n'est pas déjà prise */
function nearestFloor(k: Kitchen, x: number, z: number, used: Set<number>): number {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < k.cells.length; i++) {
    if (!walkable(k.cells[i]!) || k.section[i] !== 0 || used.has(i) || k.team[i] !== 0) continue;
    const [cx, cz] = cellCenter(k, i);
    const d = (cx - x) ** 2 + (cz - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (best >= 0) used.add(best);
  return best;
}

/** La case de sol devant le passe (où le patron attend la brigade) */
function passFloor(k: Kitchen, used: Set<number>): number {
  for (let i = 0; i < k.cells.length; i++) {
    if (k.cells[i] !== Cell.Pass || k.team[i] !== 0) continue;
    const x = i % k.W;
    const y = Math.floor(i / k.W);
    for (const [dx, dy] of [
      [0, 1],
      [-1, 0],
      [1, 0],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= k.W || ny >= k.H) continue;
      const j = ny * k.W + nx;
      if (walkable(k.cells[j]!) && k.section[j] === 0 && !used.has(j)) {
        used.add(j);
        return j;
      }
    }
  }
  return nearestFloor(k, 0, 0, used);
}

interface CastMember {
  avatar: AvatarConfig;
  look: ToqueLook;
  role: Actor["role"];
}

/**
 * Le metteur en scène : il pose les personnages dans la cuisine, les fait parler (la tête qui hoche, un petit
 * sautillement), fête avec la brigade, et fait glisser la caméra d'un plan à l'autre (le survol d'ouverture, le gros
 * plan sur qui parle, le plan large pour le narrateur, le retour au cadrage du jeu).
 */
class Director {
  private actors: Actor[] = [];
  private raf = 0;
  private last = performance.now();
  private t = 0;
  private cam: { pos: THREE.Vector3; target: THREE.Vector3 };
  private shot: { pos: THREE.Vector3; target: THREE.Vector3 };
  private speaking: Actor["role"] | "none" = "none";
  private cheering = false;
  private leaving: { until: number; then: () => void } | null = null;
  private center = new THREE.Vector3();

  constructor(
    private ks: KitchenScene,
    private own: boolean,
    cast: CastMember[],
    kind: CinematicProps["kind"],
  ) {
    const k = ks.kitchen;
    const used = new Set<number>();
    const place = (i: number) => {
      const [x, z] = cellCenter(k, i);
      return new THREE.Vector3(x, 0, z);
    };
    // Le milieu de la cuisine, un peu vers l'avant : là où regardent les personnages
    this.center.set(0, 0, 0.5);
    cast.forEach((c) => {
      let cell: number;
      if (c.role === "host") cell = kind === "arrival" ? passFloor(k, used) : nearestFloor(k, 0.4, 0.6, used);
      else if (c.role === "player") cell = nearestFloor(k, -0.9, 1.1, used);
      else {
        // Les amis de la route, en arc derrière Mémé
        const m = cast.filter((x) => x.role === "guest").indexOf(c);
        const count = cast.filter((x) => x.role === "guest").length;
        const a = Math.PI * (0.15 + (0.7 * m) / Math.max(1, count - 1));
        cell = nearestFloor(k, Math.cos(a) * -3.2, -0.9 - Math.sin(a) * 1.2, used);
      }
      if (cell < 0) return;
      const pos = place(cell);
      const model = new ChefModel({ avatar: c.avatar, look: c.look, color: c.role === "player" ? "#e2483d" : "#c9a24a" }, TOUCH);
      model.group.position.copy(pos);
      this.ks.scene.add(model.group);
      void headCanvas(c.avatar).then((cv) => model.setHead(cv));
      this.actors.push({ model, role: c.role, pos, face: new THREE.Vector3() });
    });
    // Chacun regarde vers les autres (l'hôte vers la cuisine, la brigade vers l'hôte)
    const host = this.actors.find((a) => a.role === "host");
    for (const a of this.actors) {
      const to = a.role === "host" || !host ? this.center.clone() : host.pos.clone();
      if (a.role === "host" && kind === "arrival") to.set(0, 0, k.H / 2);
      const d = to.sub(a.pos).setY(0);
      if (d.lengthSq() < 0.01) d.set(0, 0, 1);
      // Toujours un peu tourné vers la caméra (qui regarde depuis le bas de l'écran)
      d.normalize()
        .add(new THREE.Vector3(0, 0, 0.6))
        .normalize();
      a.face.copy(d);
      a.model.group.rotation.y = Math.atan2(d.x, d.z);
    }
    // L'ouverture : un survol plus haut et plus loin que le cadrage du jeu, qui descend doucement
    const g = ks.gameCamera;
    const back = g.pos.clone().sub(g.target);
    this.cam = {
      pos: g.pos
        .clone()
        .add(back.clone().multiplyScalar(0.25))
        .add(new THREE.Vector3(-2.2, 2.4, 0)),
      target: g.target.clone(),
    };
    this.shot = { pos: g.pos.clone().add(new THREE.Vector3(1.2, 0.6, 0)), target: g.target.clone() };
    ks.setCamera(this.cam.pos, this.cam.target);
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Qui parle maintenant (son gros plan), ou le narrateur (plan large), ou la brigade qui répond (on fête) */
  speak(who: Actor["role"] | "none", cheer = false) {
    this.speaking = who;
    this.cheering = cheer;
    const a = this.actors.find((x) => x.role === who) ?? null;
    if (!a) {
      // Plan large : le cadrage du jeu, un peu plus bas et plus près
      const g = this.ks.gameCamera;
      const toward = g.target.clone().sub(g.pos).multiplyScalar(0.22);
      this.shot = {
        pos: g.pos
          .clone()
          .add(toward)
          .add(new THREE.Vector3(0, -0.6, 0)),
        target: g.target.clone(),
      };
      return;
    }
    const head = a.pos.clone().add(new THREE.Vector3(0, 0.62, 0));
    const side = new THREE.Vector3(a.face.z, 0, -a.face.x).multiplyScalar(who === "host" ? 0.55 : -0.55);
    const pos = a.pos
      .clone()
      .addScaledVector(a.face, 2.3)
      .add(side)
      .add(new THREE.Vector3(0, 1.45, 0));
    this.shot = { pos, target: head };
  }

  /** La fin : la caméra rejoint le cadrage du jeu, puis on rend la main */
  leave(then: () => void) {
    const g = this.ks.gameCamera;
    this.shot = { pos: g.pos, target: g.target };
    this.speaking = "none";
    this.leaving = { until: this.t + 0.75, then };
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    // La caméra glisse vers son plan (et dérive un peu, pour que l'image vive)
    const k = 1 - Math.exp(-dt * (this.leaving ? 5 : 2.2));
    this.cam.pos.lerp(this.shot.pos, k);
    this.cam.target.lerp(this.shot.target, k);
    const drift = new THREE.Vector3(Math.sin(this.t * 0.35) * 0.12, Math.sin(this.t * 0.27) * 0.05, 0);
    this.ks.setCamera(this.cam.pos.clone().add(drift), this.cam.target);
    for (const [n, a] of this.actors.entries()) {
      const talking = this.speaking === a.role;
      const cheer = this.cheering && a.role !== "host";
      a.model.animate(
        { speed: 0, carrying: false, act: 0, dash: false, stun: false, cheer: cheer ? (this.t + n * 0.3) % 1.4 : -1 },
        this.t + n,
        dt,
      );
      a.model.group.position.y = talking ? Math.abs(Math.sin(this.t * 7.5)) * 0.022 : 0;
      a.model.root.rotation.y = talking ? Math.sin(this.t * 2.6) * 0.14 : 0;
    }
    if (this.own) this.ks.render(dt, null);
    if (this.leaving && this.t >= this.leaving.until) {
      const then = this.leaving.then;
      this.leaving = null;
      then();
    }
  };

  dispose() {
    cancelAnimationFrame(this.raf);
    for (const a of this.actors) {
      a.model.group.removeFromParent();
      a.model.dispose();
    }
    this.actors = [];
    this.ks.setCamera(null);
  }
}

export interface CinematicProps {
  kind: "intro" | "arrival" | "finale";
  /** La cuisine (l'arrivée) */
  kitchen?: KitchenId;
  /** La scène du jeu, déjà prête (l'arrivée se joue dans la vraie cuisine) ; sinon la cinématique monte la sienne */
  scene?: KitchenScene | null;
  onDone: () => void;
}

/** Les répliques, qui les dit, et où ça se passe */
function script(kind: CinematicProps["kind"], kitchen: KitchenId): { lines: Line[]; host: Host; place: KitchenId } {
  if (kind === "intro") return { lines: INTRO, host: MEME, place: "bistrot" };
  if (kind === "finale") return { lines: FINALE, host: MEME, place: "banquet" };
  return { lines: ARRIVALS[kitchen], host: HOSTS[kitchen], place: kitchen };
}

export function Cinematic({ kind, kitchen = "bistrot", scene = null, onDone }: CinematicProps) {
  const box = useRef<HTMLDivElement>(null);
  const director = useRef<Director | null>(null);
  const voice = useRef<Babble | null>(null);
  const me = useSession((s) => s.user);
  const { lines, host, place } = script(kind, kitchen);
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState(0);
  const line = lines[Math.min(i, lines.length - 1)]!;
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    voice.current?.hush();
    if (director.current) director.current.leave(onDone);
    else onDone();
  };

  // La scène : celle du jeu (l'arrivée), ou la sienne (l'intro au bistrot, le final au banquet)
  useEffect(() => {
    let own: KitchenScene | null = null;
    let stopped = false;
    const cast: CastMember[] = [{ avatar: hostAvatar(host), look: hostLook(host), role: "host" }];
    if (kind !== "arrival" && me) cast.push({ avatar: me.avatar, look: savedLook() ?? DEFAULT_LOOK, role: "player" });
    if (kind === "finale")
      for (const k of ["creperie", "cantine", "pizzeria", "brasserie", "chalet", "train", "guinguette"] as const)
        cast.push({ avatar: hostAvatar(HOSTS[k]), look: hostLook(HOSTS[k]), role: "guest" });
    const start = (ks: KitchenScene, mine: boolean) => {
      if (stopped) return;
      ks.showNames = false;
      director.current = new Director(ks, mine, cast, kind);
      setReady(true);
    };
    if (scene) start(scene, false);
    else if (box.current) {
      own = new KitchenScene(box.current, place, false);
      void own.prepare().then(() => own && start(own, true));
    }
    voice.current = new Babble();
    return () => {
      stopped = true;
      director.current?.dispose();
      director.current = null;
      if (scene) scene.showNames = true;
      own?.dispose();
      voice.current?.dispose();
      voice.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Le titre d'abord (le survol de la cuisine), puis la première réplique
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => setStarted(true), 1300);
    return () => window.clearTimeout(t);
  }, [ready]);

  // Chaque réplique : le gros plan, la voix, et le texte qui s'écrit
  useEffect(() => {
    if (!started) return;
    setTyped(0);
    const who = line.who === "brigade" ? "player" : line.who === "voix" ? "none" : "host";
    director.current?.speak(who, line.who === "brigade" || line.who === "voix");
    const v = voice.current;
    if (v) {
      v.hush();
      const mood = moodOf(line.text);
      const seed = hashText(line.text);
      if (line.who === "brigade") v.chorus(mood, seed);
      else if (line.who !== "voix") v.say(VOICES[HOST_VOICE[place]], mood, seed);
    }
    const t = window.setInterval(() => setTyped((n) => (n >= line.text.length ? n : n + 2)), 26);
    return () => window.clearInterval(t);
  }, [i, started]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!started || typed < line.text.length) return;
    const t = window.setTimeout(() => (i + 1 >= lines.length ? finish() : setI(i + 1)), Math.max(1700, line.text.length * 42));
    return () => window.clearTimeout(t);
  }, [typed, i, started]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = () => {
    unlockAudio();
    if (!started) setStarted(true);
    else if (typed < line.text.length) setTyped(line.text.length);
    else if (i + 1 >= lines.length) finish();
    else setI(i + 1);
  };
  const who = line.who === "brigade" ? "La brigade" : line.who === "voix" ? "" : host.name;
  const role = line.who === "brigade" || line.who === "voix" ? "" : host.role;
  const face = line.who === "brigade" ? (me?.avatar ?? null) : line.who === "voix" ? null : hostAvatar(host);
  const title = kind === "arrival" ? KITCHENS[kitchen].name : kind === "intro" ? "La roulotte de Mémé" : "Le banquet de la fête";
  const subtitle = kind === "arrival" ? KITCHENS[kitchen].place : kind === "intro" ? "Au bistrot de Mémé Jeanne" : "La fête du village";

  return (
    <div
      className={`tq-cine is-${kind} ${scene ? "is-in-game" : ""} ${ready ? "is-ready" : ""}`}
      onClick={next}
      role="dialog"
      aria-label={title}
    >
      {!scene && <div ref={box} className="tq-cine-stage" />}
      <div className="tq-cine-bars" aria-hidden="true" />
      {ready && (
        <header className={`tq-cine-title ${started ? "is-small" : ""}`}>
          <span>{title}</span>
          <small>{subtitle}</small>
        </header>
      )}
      {started && (
        <div className={`tq-dlg ${line.who === "voix" ? "is-voice" : ""}`} key={i} aria-live="polite">
          {face && (
            <span className="tq-dlg-face">
              <AvatarDrawing avatar={face} size={96} title={who} />
            </span>
          )}
          <div className="tq-dlg-card">
            {who && (
              <div className="tq-dlg-who">
                <strong>{who}</strong>
                {role && <small>{role}</small>}
              </div>
            )}
            <p className="tq-dlg-text">
              {line.text.slice(0, typed)}
              <span className="tq-dlg-rest" aria-hidden="true">
                {line.text.slice(typed)}
              </span>
            </p>
            <div className="tq-dlg-foot">
              <span className="tq-dlg-dots" aria-hidden="true">
                {lines.map((_, n) => (
                  <span key={n} className={n === i ? "is-on" : n < i ? "is-done" : ""} />
                ))}
              </span>
              <span className={`tq-dlg-hint ${typed >= line.text.length ? "is-shown" : ""}`}>
                {i + 1 >= lines.length ? "Touche pour commencer" : "Touche pour continuer"}
              </span>
            </div>
          </div>
        </div>
      )}
      <button
        className="btn btn-sm tq-cine-skip"
        onClick={(e) => {
          e.stopPropagation();
          finish();
        }}
      >
        Passer
      </button>
    </div>
  );
}
