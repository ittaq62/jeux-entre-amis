// Les parcours de nuit (la règle « De nuit ») : les mêmes trous, à la nuit tombée. Le ciel de chaque thème passe à la
// nuit (bleu profond, étoiles, la lune à la place du soleil) ; des lampions courent le long des bordures, le trou luit
// d'un anneau doré, et au Jardin comme dans la jungle des lucioles flottent au-dessus des pistes. Rien ne change au jeu :
// seulement la lumière.

import * as THREE from "three";
import { CUP_R, type Course } from "../../../shared/games/minigolf/course.ts";
import type { CourseId } from "../../../shared/games/minigolf/courses.ts";
import type { SkyDef } from "./sky.ts";

/** Une couleur entre deux autres */
function mix(a: number, b: number, k: number): number {
  return new THREE.Color(a).lerp(new THREE.Color(b), k).getHex();
}

/**
 * Le ciel d'un thème, la nuit : le haut bleu nuit, l'horizon qui garde un peu de sa couleur, la lune (bleutée, plus
 * faible) en face du soleil, les étoiles, une brume sombre ; les lumières ont leur halo plus tôt. Un ciel déjà nocturne
 * (la Lune) reste tel quel
 */
export function nightSky(s: SkyDef): SkyDef {
  if (s.stars) return s;
  const [sx, , sz] = s.sun;
  return {
    ...s,
    top: 0x0a1230,
    horizon: mix(s.horizon, 0x26335e, 0.78),
    bottom: mix(s.bottom, 0x0d1220, 0.75),
    sun: [-sx * 0.7, 0.62, -sz * 0.7],
    sunColor: 0xc6d4ff,
    sunIntensity: 1.55,
    hemiSky: 0x5d72ac,
    hemiGround: mix(s.hemiGround, 0x10141c, 0.6),
    hemiIntensity: 0.8,
    clouds: s.clouds * 0.45,
    cloudColor: 0x46557a,
    fog: 0x131b33,
    exposure: s.exposure * 1.06,
    stars: 1,
    grade: { warm: -0.03, sat: 0.94, vignette: 0.42 },
    bloom: 0.82,
    ...(s.ridges
      ? {
          ridges: {
            ...s.ridges,
            far: mix(s.ridges.far, 0x1b2440, 0.75),
            near: mix(s.ridges.near, 0x0c1120, 0.8),
            ...(s.ridges.caps !== undefined ? { caps: mix(s.ridges.caps, 0x8a96b8, 0.5) } : {}),
          },
        }
      : {}),
  };
}

/** Les thèmes où des lucioles flottent la nuit */
const FIREFLIES: ReadonlySet<CourseId> = new Set(["jardin", "jungle"]);

/** Un lampion tous les tant de mètres le long des bordures, et pas plus de tant en tout */
const BULB_STEP = 0.85;
const BULB_MAX = 260;
const BULB_COLORS = [0xffd27a, 0xffb35c, 0xfff1d0];
const FLY_COUNT = 34;

export class NightLights {
  readonly group = new THREE.Group();
  private bulbs: THREE.InstancedMesh | null = null;
  private bulbMat: THREE.MeshBasicMaterial;
  private rings: THREE.Mesh[] = [];
  private ringMat: THREE.MeshBasicMaterial;
  private flies: { pts: THREE.Points; base: Float32Array; ph: Float32Array } | null = null;

  constructor(c: Course, theme: CourseId) {
    this.group.name = "nuit";
    // Les lampions, sur le haut des bordures
    const spots: [number, number, number][] = [];
    for (const w of c.walls) {
      if (w.kind !== "rail") continue;
      const len = Math.hypot(w.bx - w.ax, w.bz - w.az);
      const n = Math.max(1, Math.round(len / BULB_STEP));
      for (let i = 0; i < n && spots.length < BULB_MAX; i++) {
        const k = (i + 0.5) / n;
        spots.push([w.ax + (w.bx - w.ax) * k, w.a1 + (w.b1 - w.a1) * k + 0.05, w.az + (w.bz - w.az) * k]);
      }
    }
    this.bulbMat = new THREE.MeshBasicMaterial({ toneMapped: false });
    if (spots.length > 0) {
      const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.026, 10, 8), this.bulbMat, spots.length);
      const m = new THREE.Matrix4();
      const col = new THREE.Color();
      spots.forEach(([x, y, z], i) => {
        m.makeTranslation(x, y, z);
        bulbs.setMatrixAt(i, m);
        // Plus vives que le blanc : leur halo se voit
        bulbs.setColorAt(i, col.set(BULB_COLORS[i % BULB_COLORS.length]!).multiplyScalar(1.35));
      });
      bulbs.instanceMatrix.needsUpdate = true;
      if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
      this.bulbs = bulbs;
      this.group.add(bulbs);
    }
    // Le trou qui luit : un anneau doré sur son bord
    this.ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffe39a).multiplyScalar(1.5),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    for (const cup of c.cups) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(CUP_R * 1.02, CUP_R * 1.32, 40), this.ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(cup.x, cup.rim + 0.004, cup.z);
      ring.renderOrder = 2;
      this.rings.push(ring);
      this.group.add(ring);
    }
    // Les lucioles, au-dessus des pistes
    if (FIREFLIES.has(theme)) {
      const b = c.box;
      const y0 = c.cups[0]?.rim ?? 0;
      const base = new Float32Array(FLY_COUNT * 3);
      const ph = new Float32Array(FLY_COUNT);
      let s = 0x9e3779b1;
      const rnd = () => (s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296;
      for (let i = 0; i < FLY_COUNT; i++) {
        base[i * 3] = b.x0 - 1.5 + rnd() * (b.x1 - b.x0 + 3);
        base[i * 3 + 1] = y0 + 0.25 + rnd() * 1.1;
        base[i * 3 + 2] = b.z0 - 1.5 + rnd() * (b.z1 - b.z0 + 3);
        ph[i] = rnd() * Math.PI * 2;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(base.slice(), 3));
      geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(FLY_COUNT * 3), 3));
      const pts = new THREE.Points(
        geo,
        new THREE.PointsMaterial({
          size: 0.075,
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        }),
      );
      pts.frustumCulled = false;
      this.flies = { pts, base, ph };
      this.group.add(pts);
    }
  }

  /** À chaque image : les lampions qui vacillent à peine, l'anneau du trou qui respire, les lucioles qui errent */
  tick(t: number) {
    this.bulbMat.color.setScalar(0.94 + Math.sin(t * 2.3) * 0.04 + Math.sin(t * 5.1) * 0.02);
    this.ringMat.opacity = 0.7 + Math.sin(t * 1.6) * 0.15;
    const f = this.flies;
    if (!f) return;
    const pos = f.pts.geometry.getAttribute("position") as THREE.BufferAttribute;
    const col = f.pts.geometry.getAttribute("color") as THREE.BufferAttribute;
    for (let i = 0; i < FLY_COUNT; i++) {
      const p = f.ph[i]!;
      pos.setXYZ(
        i,
        f.base[i * 3]! + Math.sin(t * 0.31 + p) * 0.6 + Math.sin(t * 0.83 + p * 2) * 0.15,
        f.base[i * 3 + 1]! + Math.sin(t * 0.57 + p * 3) * 0.18,
        f.base[i * 3 + 2]! + Math.cos(t * 0.27 + p) * 0.6,
      );
      // Elles s'allument et s'éteignent chacune à son rythme
      const glow = Math.max(0, Math.sin(t * 1.1 + p * 5)) ** 3;
      col.setXYZ(i, 1.6 * glow, 2.0 * glow, 0.6 * glow);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  dispose() {
    this.bulbs?.geometry.dispose();
    this.bulbMat.dispose();
    for (const r of this.rings) r.geometry.dispose();
    this.ringMat.dispose();
    if (this.flies) {
      this.flies.pts.geometry.dispose();
      (this.flies.pts.material as THREE.Material).dispose();
    }
  }
}
