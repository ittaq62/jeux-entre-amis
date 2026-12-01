// La scène 3D d'un trou : le rendu, le ciel et le soleil du thème, le trou et son décor, les balles, la flèche de
// visée, et la caméra (que le jeu pilote). La qualité s'allège d'elle-même sur un appareil qui peine.

import * as THREE from "three";
import { BONUS_INFO, type BonusSpot } from "../../../shared/games/minigolf/bonus.ts";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { BALL_R, heightAt, tileAt, tileHeight, type Course } from "../../../shared/games/minigolf/course.ts";
import type { CourseId } from "../../../shared/games/minigolf/courses.ts";
import { segClosest } from "../../../shared/games/minigolf/geom.ts";
import { Shake } from "../../lib/feel.ts";
import { NightLights, nightSky } from "./night.ts";
import type { BallLook } from "../../../shared/games/minigolf/looks.ts";
import { AutoQuality } from "../../lib/autoQuality.ts";
import { warmThree } from "../../lib/prepare.ts";
import { releaseRenderer } from "../../lib/releaseGl.ts";
import { BallModel } from "./ball.ts";
import { buildHoleMeshes, type HoleMeshes } from "./holeMesh.ts";
import { Sky } from "./sky.ts";
import { seeded, type Theme } from "./themes/common.ts";
import { themeOf } from "./themes/index.ts";

const TOUCH = typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false);

export class HoleScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.05, 900);
  private sun = new THREE.DirectionalLight(0xffffff, 3);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  private sky: Sky | null = null;
  private themeId: CourseId | null = null;
  /** La règle « De nuit » : le ciel de la nuit, les lampions (night.ts) */
  private themeNight = false;
  private nightLights: NightLights | null = null;
  private theme: Theme | null = null;
  private envMap: THREE.Texture | null = null;
  private hole: HoleMeshes | null = null;
  private decor: THREE.Group | null = null;
  /** Les bulles bonus du trou : chacune flotte et tourne ; prise, elle éclate */
  private bubbles: { root: THREE.Group; list: { o: THREE.Group; y: number; gone: number | null }[] } | null = null;
  private clock = 0;
  private tmpDir = new THREE.Vector3();
  private course: Course | null = null;
  private balls = new Map<string, BallModel>();
  private aim: THREE.Group;
  private aimArrow: THREE.Mesh;
  private aimLine: THREE.Mesh;
  private aimMat: THREE.MeshBasicMaterial;
  private aimLineMat: THREE.MeshBasicMaterial;
  /** L'anneau autour de sa balle quand c'est à lui : on l'attrape pour tirer */
  private grab: THREE.Mesh;
  private host: HTMLElement;
  private baseRatio = Math.min(window.devicePixelRatio || 1, TOUCH ? 2 : 2);
  /** Les effets de l'image (le halo des lumières, l'étalonnage) : le premier cran qu'on retire si l'appareil peine */
  private composer: EffectComposer | null = null;
  private grade: ShaderPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private effects = true;
  private quality = new AutoQuality({ levers: ["effets", "pixels", "pixels", "ombres"], apply: (on) => this.applyQuality(on) });
  private ro: ResizeObserver;

  constructor(host: HTMLElement) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: !TOUCH || this.baseRatio < 2, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(this.baseRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = "mg-canvas";
    host.appendChild(this.renderer.domElement);
    this.sun.castShadow = true;
    const size = TOUCH ? 2048 : 4096;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target, this.hemi);

    // La visée : un pointillé court devant la balle (la direction, arrêté au premier mur), et une flèche dont la
    // longueur et la couleur disent la force. Elle épouse la pente et se dessine par-dessus tout le reste (sans test de
    // profondeur, en dernier) : une montée, une bordure ou un décor ne la coupent jamais
    this.aim = new THREE.Group();
    this.aim.rotation.order = "YXZ";
    // (hors de l'étalonnage de l'image : la couleur de la force reste franche)
    this.aimMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const arrow = new THREE.Shape();
    arrow.moveTo(-0.022, 0);
    arrow.lineTo(0.022, 0);
    arrow.lineTo(0.03, 0.78);
    arrow.lineTo(0.075, 0.76);
    arrow.lineTo(0, 1);
    arrow.lineTo(-0.075, 0.76);
    arrow.lineTo(-0.03, 0.78);
    this.aimArrow = new THREE.Mesh(new THREE.ShapeGeometry(arrow), this.aimMat);
    this.aimArrow.rotation.x = -Math.PI / 2;
    this.aimArrow.renderOrder = 1001;
    this.aimLineMat = new THREE.MeshBasicMaterial({
      map: dotsTex(),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const dots = new THREE.Mesh(new THREE.PlaneGeometry(0.034, 1), this.aimLineMat);
    dots.rotation.x = -Math.PI / 2;
    dots.renderOrder = 1000;
    this.aimLine = dots;
    this.aim.add(this.aimArrow, this.aimLine);
    this.aim.visible = false;
    this.scene.add(this.aim);
    this.grab = new THREE.Mesh(
      new THREE.RingGeometry(BALL_R * 1.75, BALL_R * 2.1, 48),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }),
    );
    this.grab.rotation.x = -Math.PI / 2;
    this.grab.renderOrder = 11;
    this.grab.visible = false;
    this.scene.add(this.grab);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
  }

  private applyQuality(on: readonly boolean[]) {
    this.effects = !on[0];
    this.renderer.setPixelRatio(this.baseRatio * (on[2] ? 0.66 : on[1] ? 0.82 : 1));
    this.renderer.shadowMap.enabled = !on[3];
    this.sun.castShadow = !on[3];
    this.resize();
  }

  /** Le halo des lumières et l'étalonnage de l'image (une image un peu plus chaude, un peu plus franche, les bords assombris) */
  private makeComposer() {
    const size = this.renderer.getSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: TOUCH ? 0 : 4 });
    const composer = new EffectComposer(this.renderer, target);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.32, 0.5, this.theme?.sky.bloom ?? 1.05);
    composer.addPass(bloom);
    this.bloom = bloom;
    composer.addPass(new OutputPass());
    const grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uWarm: { value: 0.04 }, uSat: { value: 1.08 }, uVignette: { value: 0.32 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float uWarm;
        uniform float uSat;
        uniform float uVignette;
        varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(grey), c, uSat);
          c += vec3(uWarm, uWarm * 0.35, -uWarm * 0.6) * (1.0 - grey);
          c = (c - 0.5) * 1.04 + 0.5;
          vec2 d = vUv - 0.5;
          c *= 1.0 - uVignette * smoothstep(0.32, 0.85, length(d * vec2(1.15, 1.0)));
          gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        }`,
    });
    composer.addPass(grade);
    this.grade = grade;
    const g = this.theme?.sky.grade;
    if (g) {
      grade.uniforms.uWarm!.value = g.warm;
      grade.uniforms.uSat!.value = g.sat;
      grade.uniforms.uVignette!.value = g.vignette;
    }
    composer.setPixelRatio(this.renderer.getPixelRatio());
    composer.setSize(size.x, size.y);
    this.composer = composer;
  }

  resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Le trou à montrer (et son thème) ; `seed` tire le décor, toujours le même pour un trou ; `night` : de nuit */
  setHole(course: Course, courseId: CourseId, seed: number, night = false) {
    if (this.themeId !== courseId || this.themeNight !== night) this.setTheme(courseId, night);
    const theme = this.theme!;
    if (this.hole) {
      this.scene.remove(this.hole.root);
      this.hole.dispose();
    }
    if (this.decor) {
      this.scene.remove(this.decor);
      this.decor.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    }
    this.course = course;
    this.hole = buildHoleMeshes(course, theme.kit);
    this.scene.add(this.hole.root);
    this.decor = theme.decor(course, seeded(seed));
    this.scene.add(this.decor);
    // De nuit : les lampions des bordures, l'anneau du trou, les lucioles
    if (this.nightLights) {
      this.scene.remove(this.nightLights.group);
      this.nightLights.dispose();
      this.nightLights = null;
    }
    if (night) {
      this.nightLights = new NightLights(course, courseId);
      this.scene.add(this.nightLights.group);
    }
    // Les ombres nettes couvrent le trou et un peu autour
    const b = course.box;
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;
    const r = Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2 + 3;
    const dir = new THREE.Vector3(...(night ? nightSky(theme.sky) : theme.sky).sun).normalize();
    this.sun.position.set(cx + dir.x * 40, dir.y * 40, cz + dir.z * 40);
    this.sun.target.position.set(cx, 0, cz);
    const cam = this.sun.shadow.camera;
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.near = 1;
    cam.far = 90;
    cam.updateProjectionMatrix();
  }

  private setTheme(id: CourseId, night: boolean) {
    this.themeId = id;
    this.themeNight = night;
    const theme = themeOf(id);
    this.theme = theme;
    const s = night ? nightSky(theme.sky) : theme.sky;
    if (this.sky) {
      this.scene.remove(this.sky.mesh);
      this.sky.dispose();
    }
    this.sky = new Sky(s);
    this.scene.add(this.sky.mesh);
    this.envMap?.dispose();
    this.envMap = this.sky.environment(this.renderer);
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.85;
    this.scene.fog = new THREE.Fog(s.fog, s.fogNear, s.fogFar);
    this.sun.color.set(s.sunColor);
    this.sun.intensity = s.sunIntensity;
    this.hemi.color.set(s.hemiSky);
    this.hemi.groundColor.set(s.hemiGround);
    this.hemi.intensity = s.hemiIntensity;
    this.renderer.toneMappingExposure = s.exposure;
    if (this.bloom) this.bloom.threshold = s.bloom ?? 1.05;
    if (this.grade) {
      this.grade.uniforms.uWarm!.value = s.grade?.warm ?? 0.04;
      this.grade.uniforms.uSat!.value = s.grade?.sat ?? 1.08;
      this.grade.uniforms.uVignette!.value = s.grade?.vignette ?? 0.32;
    }
  }

  /** La balle d'un joueur (créée la première fois) */
  ball(id: string, look: BallLook, mine: boolean, name?: string): BallModel {
    let b = this.balls.get(id);
    if (!b) {
      b = new BallModel(look, mine, name);
      this.balls.set(id, b);
      this.scene.add(b.group);
      if (b.fx) this.scene.add(b.fx);
    }
    return b;
  }

  dropBall(id: string) {
    const b = this.balls.get(id);
    if (!b) return;
    this.scene.remove(b.group);
    if (b.fx) this.scene.remove(b.fx);
    b.dispose();
    this.balls.delete(id);
  }

  /** La hauteur du sol sous un point (pour poser les balles et leur ombre) */
  groundAt(x: number, z: number): number {
    const c = this.course;
    if (!c) return 0;
    const t = tileAt(c, x, z);
    return t >= 0 ? tileHeight(c, t, x, z) : c.outY;
  }

  /**
   * La visée sur une balle : sa direction (le pointillé, court) et sa force (la flèche, si `power` > 0). `ghost` : celle
   * d'un autre joueur, qu'on regarde viser (plus pâle)
   */
  setAim(at: { x: number; y: number; z: number } | null, angle = 0, power = 0, ghost = false) {
    if (!at || !this.course) {
      this.aim.visible = false;
      return;
    }
    this.aim.visible = true;
    const y = this.groundAt(at.x, at.z) + 0.012;
    this.aim.position.set(at.x, y, at.z);
    this.aim.rotation.y = -angle - Math.PI / 2;
    // La flèche : jusqu'à un mètre, du vert au rouge, qui part du bord de la balle
    this.aimArrow.visible = power > 0.001;
    const len = 0.12 + power * 0.95;
    this.aimArrow.scale.set(1 + power * 0.4, len, 1);
    this.aimArrow.position.z = -BALL_R * 1.1;
    this.aimMat.color.setHSL(0.33 - power * 0.33, 0.9, 0.5);
    this.aimMat.opacity = ghost ? 0.55 : 0.92;
    // Le pointillé : un mètre et demi au plus, arrêté au premier mur, qui s'efface au bout
    const reach = Math.min(rayToWall(this.course, at.x, at.z, angle, AIM_GUIDE), AIM_GUIDE);
    // Penchée comme le sol devant la balle : de sa hauteur sous la balle à celle au bout du pointillé (jamais au-delà
    // d'une bordure, où le sol n'est plus celui du parcours)
    const ahead = this.groundAt(at.x + Math.cos(angle) * reach, at.z + Math.sin(angle) * reach) + 0.012;
    this.aim.rotation.x = Math.atan2(Math.max(-reach, Math.min(reach, ahead - y)), reach);
    this.aimLine.scale.set(1, reach, 1);
    this.aimLine.position.set(0, -0.002, -reach / 2);
    const tex = this.aimLineMat.map!;
    tex.repeat.set(1, reach / AIM_GUIDE);
    this.aimLineMat.opacity = ghost ? 0.5 : 0.9;
  }

  /** L'anneau qui invite à attraper sa balle (null : on le cache) ; `t` le fait respirer */
  setGrab(at: { x: number; y: number; z: number } | null, t = 0) {
    if (!at) {
      this.grab.visible = false;
      return;
    }
    this.grab.visible = true;
    this.grab.position.set(at.x, this.groundAt(at.x, at.z) + 0.02, at.z);
    const k = 0.5 + 0.5 * Math.sin(t * 3.2);
    this.grab.scale.setScalar(1 + k * 0.12);
    (this.grab.material as THREE.MeshBasicMaterial).opacity = 0.32 + k * 0.3;
  }

  /**
   * L'angle (au-dessus de l'horizontale) d'où l'on voit la balle en `at` par-dessus les murs qui sont derrière elle,
   * dans la direction `angle`, jusqu'à `max` mètres ; -Infinity s'il n'y en a pas
   */
  clearPitch(at: { x: number; y: number; z: number }, angle: number, max: number): number {
    const c = this.course;
    if (!c) return -Infinity;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    let need = -Infinity;
    for (const w of c.walls) {
      if (w.kind === "cliff") continue;
      const ex = w.bx - w.ax;
      const ez = w.bz - w.az;
      const den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const r = ((w.ax - at.x) * ez - (w.az - at.z) * ex) / den;
      const s = ((w.ax - at.x) * dz - (w.az - at.z) * dx) / den;
      if (r < 0.03 || r > max || s < 0 || s > 1) continue;
      const top = w.a1 + (w.b1 - w.a1) * s + 0.05;
      need = Math.max(need, Math.atan2(top - at.y, Math.max(0.05, r - w.t)));
    }
    return need;
  }

  /**
   * Tout préparer avant le départ (derrière l'écran de chargement) : les textures envoyées à la carte graphique, les
   * shaders compilés, quelques images de chauffe
   */
  prepare(onProgress?: (share: number) => void) {
    return warmThree(this.renderer, this.scene, this.camera, { onProgress, render: () => this.render(0, 0) });
  }

  /** Jusqu'où une balle roulerait tout droit avant le premier mur (au plus `max`) */
  reach(x: number, z: number, angle: number, max: number): number {
    return this.course ? rayToWall(this.course, x, z, angle, max) : max;
  }

  /** Le trou bouge selon son temps ; le ciel et l'eau vivent ; on dessine */
  /** Les bulles bonus du trou (null : la règle n'est pas jouée) */
  setBonus(spots: readonly BonusSpot[] | null) {
    if (this.bubbles) {
      this.scene.remove(this.bubbles.root);
      this.bubbles.root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      this.bubbles = null;
    }
    if (!spots || !this.course) return;
    const root = new THREE.Group();
    const list: { o: THREE.Group; y: number; gone: number | null }[] = [];
    for (const s of spots) {
      const info = BONUS_INFO[s.kind];
      const color = new THREE.Color(info.color);
      const o = new THREE.Group();
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(0.17, 28, 18),
        new THREE.MeshPhysicalMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.25,
          transparent: true,
          opacity: 0.3,
          roughness: 0.05,
          clearcoat: 1,
          depthWrite: false,
        }),
      );
      shell.renderOrder = 4;
      o.add(shell);
      const glow = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4, roughness: 0.4 });
      // Le signe du pouvoir, au cœur de la bulle
      if (s.kind === "power") {
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.08, 16), glow);
        tip.position.y = 0.035;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.07, 10), glow);
        stem.position.y = -0.035;
        o.add(tip, stem);
      } else if (s.kind === "magnet") {
        const u = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.018, 8, 20, Math.PI), glow);
        u.rotation.z = Math.PI;
        const l = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 8), glow);
        l.position.set(-0.05, 0.02, 0);
        const r = l.clone();
        r.position.x = 0.05;
        o.add(u, l, r);
      } else if (s.kind === "ghost") {
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glow);
        head.position.y = 0.01;
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.06, 16, 1, true), glow);
        body.position.y = -0.02;
        o.add(head, body);
      } else if (s.kind === "ice") {
        o.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), glow));
      } else {
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), glow);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.01, 6, 24), glow);
        ring.rotation.x = Math.PI / 2.4;
        o.add(core, ring);
      }
      // Sa marque au sol, pour bien voir où elle est
      const y = heightAt(this.course, s.at[0], s.at[1]);
      const mark = new THREE.Mesh(
        new THREE.RingGeometry(0.12, 0.17, 32),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false }),
      );
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(s.at[0], y + 0.006, s.at[1]);
      root.add(mark);
      o.position.set(s.at[0], y + 0.3, s.at[1]);
      o.userData.mark = mark;
      root.add(o);
      list.push({ o, y: y + 0.3, gone: null });
    }
    this.scene.add(root);
    this.bubbles = { root, list };
  }

  /** Une bulle prise : elle éclate (ou disparaît tout de suite, sans animation) */
  takeBonus(i: number, animate = true) {
    const b = this.bubbles?.list[i];
    if (!b || b.gone !== null) return;
    b.gone = animate ? this.clock : this.clock - 1;
  }

  /** Une petite secousse de la caméra (sa balle dans le trou) ; « Effets réduits » la coupe (feel.ts) */
  readonly shake = new Shake(0.035);
  private shakeOff = new THREE.Vector3();

  render(t: number, dt: number) {
    this.quality.tick(performance.now());
    this.clock += dt;
    if (this.bubbles)
      this.bubbles.list.forEach((b, i) => {
        if (b.gone !== null) {
          const k = (this.clock - b.gone) / 0.3;
          b.o.scale.setScalar(1 + Math.min(1, k) * 0.7);
          b.o.traverse((q) => {
            if (q instanceof THREE.Mesh) (q.material as THREE.Material & { opacity: number }).opacity = Math.max(0, 1 - k) * 0.5;
          });
          b.o.visible = k < 1;
          (b.o.userData.mark as THREE.Object3D).visible = false;
          return;
        }
        b.o.position.y = b.y + Math.sin(this.clock * 2 + i * 1.7) * 0.04;
        b.o.rotation.y += dt * 1.2;
      });
    this.hole?.update(t, dt);
    this.nightLights?.tick(this.clock);
    this.theme?.tick?.(t, this.decor);
    // Vu d'en haut, ce qui surplombe la piste (la tête d'un batteur, un toit) s'efface pour laisser voir les obstacles
    const above = this.decor?.userData.hideAbove as THREE.Object3D[] | undefined;
    if (above) {
      const down = this.camera.getWorldDirection(this.tmpDir).y < -0.82;
      for (const o of above) o.visible = !down;
    }
    this.sky?.update(t);
    if (this.sky) this.sky.mesh.position.copy(this.camera.position);
    // La secousse, juste autour du dessin : la caméra garde sa course
    const shaking = this.shake.offset(performance.now() / 1000, this.shakeOff);
    if (shaking) this.camera.position.add(this.shakeOff);
    if (this.effects) {
      if (!this.composer) this.makeComposer();
      this.composer!.render(dt);
    } else this.renderer.render(this.scene, this.camera);
    if (shaking) this.camera.position.sub(this.shakeOff);
  }

  /** Les drapeaux, pour les lever quand une balle approche */
  get flags(): THREE.Object3D[] {
    return this.hole?.flags ?? [];
  }

  get fps(): number {
    return this.quality.fps;
  }

  dispose() {
    this.ro.disconnect();
    for (const id of [...this.balls.keys()]) this.dropBall(id);
    this.hole?.dispose();
    this.nightLights?.dispose();
    this.decor?.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    this.sky?.dispose();
    this.envMap?.dispose();
    this.composer?.dispose();
    // La toile retirée, son contexte est rendu tout de suite (sans attendre le ramasse-miettes)
    this.renderer.domElement.remove();
    releaseRenderer(this.renderer);
  }
}

/** Jusqu'où va une ligne droite depuis (x, z) avant de toucher une bordure ou un mur */
function rayToWall(c: Course, x: number, z: number, angle: number, max: number): number {
  const dx = Math.cos(angle);
  const dz = Math.sin(angle);
  let best = max;
  for (const w of c.walls) {
    if (w.kind === "cliff") continue;
    // Intersection de la demi-droite et du segment
    const ex = w.bx - w.ax;
    const ez = w.bz - w.az;
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((w.ax - x) * ez - (w.az - z) * ex) / den;
    const s = ((w.ax - x) * dz - (w.az - z) * dx) / den;
    if (t > 0.02 && s >= 0 && s <= 1) best = Math.min(best, t - BALL_R - w.t);
  }
  for (const p of c.posts) {
    const { d2, s } = segClosest(p.x, p.z, x, z, x + dx * max, z + dz * max);
    if (d2 < (p.r + BALL_R) ** 2) best = Math.min(best, s * max - Math.sqrt((p.r + BALL_R) ** 2 - d2));
  }
  return Math.max(0.1, best);
}

/** La longueur du pointillé de visée */
const AIM_GUIDE = 1.5;

let dots: THREE.Texture | null = null;
/** Le pointillé de visée, sur toute sa longueur : des points ronds, de plus en plus petits et pâles vers le bout */
function dotsTex(): THREE.Texture {
  if (dots) return dots;
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 512;
  const g = c.getContext("2d")!;
  const n = 11;
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1);
    // Le bas de l'image est au pied de la balle
    const y = c.height - (i + 0.5) * (c.height / n);
    g.fillStyle = `rgba(255,255,255,${(1 - k * 0.85).toFixed(3)})`;
    g.beginPath();
    g.arc(16, y, 13 * (1 - k * 0.45), 0, Math.PI * 2);
    g.fill();
  }
  dots = new THREE.CanvasTexture(c);
  dots.colorSpace = THREE.SRGBColorSpace;
  return dots;
}
