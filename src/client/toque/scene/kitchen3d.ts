// La cuisine en 3D, construite d'après son plan : le sol, les murs, les plans de travail et chaque poste (la caisse et
// ce qu'elle contient, la planche, le feu et sa flamme, le four voûté et sa braise, la friteuse et son huile, l'évier et
// son robinet, l'égouttoir, le passe et sa sonnette, le retour, la poubelle). Ce qui ne bouge pas est fondu en quelques
// formes (peu d'appels de dessin) ; chaque morceau mobile (tables qui glissent, wagon, radeau) a son propre groupe.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Cell, crateGood, walkable, type Kitchen } from "../../../shared/games/toque/kitchens.ts";
import type { FoodKit } from "./food3d.ts";
import { canvasTexture, floorTexture, iceTexture, topTexture, wallTexture, type Keep } from "./textures.ts";
import type { Theme } from "./themes.ts";

/** La hauteur des plans de travail */
export const COUNTER_H = 0.58;

/** Le centre d'une case dans la scène (sans le décalage de son morceau mobile) */
export function cellCenter(k: Kitchen, i: number): [number, number] {
  return [(i % k.W) + 0.5 - k.W / 2, Math.floor(i / k.W) + 0.5 - k.H / 2];
}

/** Ce qui s'anime sur un poste */
export interface StationFx {
  cell: number;
  kind: Cell;
  /** La flamme sous la marmite ou la poêle, la braise du four, l'huile qui frémit, l'eau de l'évier */
  flame?: THREE.Mesh;
  glow?: THREE.Mesh;
  oil?: THREE.Mesh;
  water?: THREE.Mesh;
  /** Le passe : l'anneau lumineux où se pose l'assiette, et le tapis devant */
  ring?: THREE.Mesh;
  mat?: THREE.Mesh;
  /** La hauteur où se pose ce qu'on y met */
  seat: number;
  /** Le côté d'où l'on s'en sert (vers le sol voisin) : un angle autour de la verticale */
  face: number;
}

export interface Kitchen3D {
  root: THREE.Group;
  /** Un groupe par morceau de cuisine (0 : immobile), déplacé par la scène */
  sections: THREE.Group[];
  stations: Map<number, StationFx>;
  /** Les bords de ce qu'on voit de la cuisine (pour cadrer la caméra) */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

/** Le côté d'où l'on se sert d'une case : vers sa première voisine où l'on marche (le bas de l'écran d'abord) */
function faceOf(k: Kitchen, i: number): number {
  const x = i % k.W;
  const y = Math.floor(i / k.W);
  const dirs: [number, number, number][] = [
    [0, 1, 0],
    [0, -1, Math.PI],
    [1, 0, Math.PI / 2],
    [-1, 0, -Math.PI / 2],
  ];
  for (const [dx, dy, a] of dirs) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= k.W || ny >= k.H) continue;
    const j = ny * k.W + nx;
    if (walkable(k.cells[j]!) && k.section[j] === k.section[i]) return a;
  }
  return 0;
}

export function buildKitchen3D(k: Kitchen, theme: Theme, kit: FoodKit, keep: Keep, touch: boolean): Kitchen3D {
  const root = new THREE.Group();
  const sectionCount = Math.max(1, k.moving.length);
  const sections: THREE.Group[] = [];
  for (let s = 0; s < sectionCount; s++) {
    const g = new THREE.Group();
    sections.push(g);
    root.add(g);
  }
  const stations = new Map<number, StationFx>();

  // Les matières
  const floorTex = floorTexture(keep, theme.floor, k.id.length);
  const floorMat = keep(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78 }));
  const iceMat = keep(new THREE.MeshStandardMaterial({ map: iceTexture(keep), roughness: 0.12, metalness: 0.05 }));
  const topMat = keep(
    new THREE.MeshStandardMaterial({
      map: topTexture(keep, theme.top),
      // Mat : un dessus trop brillant renverrait le soleil en plein dans la caméra (une tache blanche)
      roughness: theme.top === "inox" || theme.top === "zinc" ? 0.55 : theme.top === "marbre" ? 0.42 : 0.68,
      metalness: theme.top === "inox" || theme.top === "zinc" ? 0.35 : 0,
    }),
  );
  const bodyMat = keep(new THREE.MeshStandardMaterial({ color: theme.body, roughness: 0.62 }));
  const darkMat = keep(new THREE.MeshStandardMaterial({ color: "#1c1c20", roughness: 0.55 }));
  const steelMat = keep(new THREE.MeshStandardMaterial({ color: "#b8bec6", roughness: 0.42, metalness: 0.7 }));
  const brassMat = keep(new THREE.MeshStandardMaterial({ color: "#d4a648", roughness: 0.3, metalness: 0.9 }));
  const woodMat = keep(new THREE.MeshStandardMaterial({ color: "#6a3e1e", roughness: 0.7 }));
  const crateMat = keep(new THREE.MeshStandardMaterial({ color: "#b98a54", roughness: 0.85 }));
  const brickMat = keep(new THREE.MeshStandardMaterial({ color: "#b0583a", roughness: 0.9 }));
  // Le passe : sa laque rouge, ses lampes, son anneau, son tapis
  const lampGlow = keep(new THREE.MeshBasicMaterial({ color: "#ffd27a", toneMapped: false }));
  const passRing = new THREE.MeshBasicMaterial({
    color: "#ffd36a",
    transparent: true,
    opacity: 0.85,
    toneMapped: false,
    depthWrite: false,
  });
  keep(passRing);
  const passMatMat = keep(
    new THREE.MeshStandardMaterial({
      map: canvasTexture(keep, 256, 208, (g, w, h) => {
        // Un tapis de caoutchouc sombre, bordé de jaune, trois chevrons qui pointent vers le passe (le haut de la toile)
        g.fillStyle = "#2a2420";
        g.beginPath();
        g.roundRect(4, 4, w - 8, h - 8, 22);
        g.fill();
        g.strokeStyle = "#f2c14a";
        g.lineWidth = 10;
        g.beginPath();
        g.roundRect(14, 14, w - 28, h - 28, 16);
        g.stroke();
        g.fillStyle = "#f2c14a";
        for (const y of [52, 104, 156]) {
          g.beginPath();
          g.moveTo(w / 2, y - 30);
          g.lineTo(w / 2 + 62, y + 12);
          g.lineTo(w / 2 + 40, y + 12);
          g.lineTo(w / 2, y - 14);
          g.lineTo(w / 2 - 40, y + 12);
          g.lineTo(w / 2 - 62, y + 12);
          g.closePath();
          g.fill();
        }
      }),
      roughness: 0.9,
      transparent: true,
    }),
  );

  // Le sol : une plaque par case de sol, fondues par morceau et par matière
  const floors: THREE.BufferGeometry[][] = sections.map(() => []);
  const ices: THREE.BufferGeometry[][] = sections.map(() => []);
  const bodies: THREE.BufferGeometry[][] = sections.map(() => []);
  const tops: THREE.BufferGeometry[][] = sections.map(() => []);
  const darks: THREE.BufferGeometry[][] = sections.map(() => []);
  const steels: THREE.BufferGeometry[][] = sections.map(() => []);
  const woods: THREE.BufferGeometry[][] = sections.map(() => []);
  const crates: THREE.BufferGeometry[][] = sections.map(() => []);
  const bricks: THREE.BufferGeometry[][] = sections.map(() => []);
  const walls: THREE.BufferGeometry[][] = sections.map(() => []);
  const brassTops: THREE.BufferGeometry[][] = sections.map(() => []);
  const brassBits: THREE.BufferGeometry[][] = sections.map(() => []);
  const trims: THREE.BufferGeometry[][] = sections.map(() => []);
  const boardTops: THREE.BufferGeometry[][] = sections.map(() => []);
  const doors: THREE.BufferGeometry[][] = sections.map(() => []);
  const passFronts: THREE.BufferGeometry[][] = sections.map(() => []);
  const passLamps: THREE.BufferGeometry[][] = sections.map(() => []);
  const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0) => {
    if (ry) geo.rotateY(ry);
    geo.translate(x, y, z);
    return geo;
  };
  const bevel = touch ? 1 : 2;
  const box = (w: number, h: number, d: number, r = 0.03) =>
    r > 0 ? new RoundedBoxGeometry(w, h, d, bevel, r) : new THREE.BoxGeometry(w, h, d);

  const minX = -k.W / 2;
  const minZ = -k.H / 2;
  let maxX = k.W / 2;
  // La cuisine s'élargit seulement si un morceau qui touche le bord droit s'en écarte (le wagon du train) ; les tables
  // qui glissent à l'intérieur (la cantine, le banquet) ne déplacent pas le mur
  for (let s = 1; s < k.moving.length; s++) {
    const m = k.motions[s];
    if (!m) continue;
    const edge = k.cells.some((_, i) => k.section[i] === s && i % k.W === k.W - 1);
    if (!edge) continue;
    for (const mv of m.moves) maxX = Math.max(maxX, k.W / 2 + mv.dx);
  }

  for (let i = 0; i < k.cells.length; i++) {
    const cell = k.cells[i]!;
    const sec = k.section[i]!;
    const [x, z] = cellCenter(k, i);
    // Sous ce qui bouge en glissant sur le sol (les tables), le sol immobile continue
    if (sec > 0 && k.under[i] !== Cell.Void && k.motions[sec]?.ground !== "void") {
      floors[0]!.push(at(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), x, 0, z));
    }
    if (cell === Cell.Void) continue;
    if (walkable(cell)) {
      (cell === Cell.Ice ? ices : floors)[sec]!.push(at(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), x, 0, z));
      continue;
    }
    // Sous chaque meuble, le sol aussi (on le voit entre les meubles)
    if (sec === 0 || k.motions[sec]?.ground === "void") floors[sec]!.push(at(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), x, 0, z));
    const face = faceOf(k, i);
    if (cell === Cell.Wall) {
      walls[sec]!.push(at(box(1, 1.05, 1, 0.02), x, 0.525, z));
      continue;
    }
    const fx: StationFx = { cell: i, kind: cell, seat: COUNTER_H, face };
    stations.set(i, fx);
    const sg = sections[sec]!;
    switch (cell) {
      case Cell.Crate: {
        // La caisse : des lattes, et l'aliment qu'elle contient bien en vue
        crates[sec]!.push(at(box(0.92, 0.46, 0.92, 0.02), x, 0.23, z));
        for (const dz of [-0.2, 0.05, 0.3]) darks[sec]!.push(at(new THREE.BoxGeometry(0.94, 0.012, 0.02), x, 0.33, z + dz - 0.05));
        const good = k.crate[i];
        if (good) {
          const g = crateGood(good);
          const show = new THREE.Group();
          const foodId = "food" in g ? g.food : g.base === "croque" ? "pain" : "patePizza";
          for (let n = 0; n < 3; n++) {
            const one = new THREE.Group();
            kit.food(one, foodId, 0.75);
            one.position.set((n - 1) * 0.24, 0.46, (n % 2) * 0.1 - 0.05);
            one.rotation.y = n * 1.7;
            show.add(one);
          }
          show.position.set(x, 0, z);
          sg.add(show);
        }
        fx.seat = 0.47;
        break;
      }
      case Cell.Trash: {
        const bin = new THREE.Mesh(
          keep(new THREE.CylinderGeometry(0.36, 0.3, 0.6, touch ? 14 : 22)),
          keep(new THREE.MeshStandardMaterial({ color: "#3f5a46", roughness: 0.5, metalness: 0.3 })),
        );
        bin.position.set(x, 0.3, z);
        bin.castShadow = bin.receiveShadow = true;
        sg.add(bin);
        const lid = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.37, 0.37, 0.05, touch ? 14 : 22)), steelMat);
        lid.position.set(x, 0.62, z);
        lid.rotation.x = 0.15;
        sg.add(lid);
        fx.glow = lid;
        fx.seat = 0.65;
        break;
      }
      default: {
        // Le meuble et son dessus
        const isOven = cell === Cell.Oven;
        bodies[sec]!.push(at(box(0.96, COUNTER_H - 0.05, 0.96, 0.03), x, (COUNTER_H - 0.05) / 2, z));
        if (cell !== Cell.Stove && cell !== Cell.Fryer && cell !== Cell.Sink && !isOven)
          tops[sec]!.push(at(box(1.0, 0.05, 1.0, 0.012), x, COUNTER_H - 0.025, z));
        // Le chant du plan de travail, côté cuisinier : une baguette plus sombre (on lit mieux chaque poste), et la
        // porte du meuble en dessous
        if (cell !== Cell.Pass) {
          trims[sec]!.push(
            at(box(0.98, 0.045, 0.06, 0.012), x + Math.sin(face) * 0.475, COUNTER_H - 0.03, z + Math.cos(face) * 0.475, face),
          );
          doors[sec]!.push(
            at(
              box(0.78, COUNTER_H - 0.22, 0.025, 0.01),
              x + Math.sin(face) * 0.485,
              (COUNTER_H - 0.05) / 2 + 0.01,
              z + Math.cos(face) * 0.485,
              face,
            ),
          );
        }
        // Le pied du meuble, en retrait et sombre
        darks[sec]!.push(at(new THREE.BoxGeometry(0.9, 0.06, 0.9), x, 0.03, z));
        stationDetail(cell, i, x, z, face, fx, sg, sec);
      }
    }
  }

  function stationDetail(cell: Cell, _i: number, x: number, z: number, face: number, fx: StationFx, sg: THREE.Group, sec: number) {
    // Un point devant le poste (du côté où l'on se tient), et un point au fond
    const fdx = Math.sin(face);
    const fdz = Math.cos(face);
    switch (cell) {
      case Cell.Board: {
        // La planche : un bois clair cerclé d'un bord sombre, pour qu'elle se détache sur n'importe quel plan de travail
        woods[sec]!.push(at(box(0.72, 0.03, 0.56, 0.014), x, COUNTER_H + 0.014, z, face));
        boardTops[sec]!.push(at(box(0.64, 0.036, 0.48, 0.012), x, COUNTER_H + 0.019, z, face));
        fx.seat = COUNTER_H + 0.035;
        break;
      }
      case Cell.Stove: {
        darks[sec]!.push(at(box(1.0, 0.06, 1.0, 0.012), x, COUNTER_H - 0.03, z));
        // Le brûleur, et sa flamme qui s'allume quand ça cuit
        steels[sec]!.push(at(new THREE.TorusGeometry(0.2, 0.025, 6, 20).rotateX(Math.PI / 2), x, COUNTER_H + 0.005, z));
        // Les boutons sur le devant
        for (const s of [-0.18, 0.18])
          darks[sec]!.push(
            at(
              new THREE.CylinderGeometry(0.035, 0.035, 0.04, 10).rotateX(Math.PI / 2),
              x + fdx * 0.49 + Math.cos(face) * s,
              COUNTER_H - 0.14,
              z + fdz * 0.49 - Math.sin(face) * s,
            ),
          );
        const flame = new THREE.Mesh(
          keep(new THREE.TorusGeometry(0.17, 0.04, 6, 24).rotateX(Math.PI / 2)),
          keep(new THREE.MeshBasicMaterial({ color: "#5aa8ff", transparent: true, opacity: 0.85, toneMapped: false })),
        );
        flame.position.set(x, COUNTER_H + 0.02, z);
        flame.visible = false;
        sg.add(flame);
        fx.flame = flame;
        fx.seat = COUNTER_H + 0.03;
        break;
      }
      case Cell.Oven: {
        // Le four à pizza : une voûte de briques sur le meuble, la gueule tournée vers le cuisinier
        darks[sec]!.push(at(box(1.0, 0.05, 1.0, 0.012), x, COUNTER_H - 0.025, z));
        const dome = new THREE.SphereGeometry(0.46, touch ? 14 : 22, touch ? 8 : 12, 0, Math.PI * 2, 0, Math.PI / 2);
        dome.scale(1, 0.95, 1);
        bricks[sec]!.push(at(dome, x - fdx * 0.04, COUNTER_H, z - fdz * 0.04));
        bricks[sec]!.push(at(new THREE.CylinderGeometry(0.09, 0.1, 0.32, 10), x - fdx * 0.22, COUNTER_H + 0.55, z - fdz * 0.22));
        // La gueule (une arche sombre) et la braise au fond
        const mouth = new THREE.Mesh(keep(new THREE.CircleGeometry(0.24, 18, 0, Math.PI)), darkMat);
        mouth.position.set(x + fdx * 0.43, COUNTER_H + 0.005, z + fdz * 0.43);
        mouth.rotation.y = face;
        sg.add(mouth);
        const glow = new THREE.Mesh(
          keep(new THREE.CircleGeometry(0.2, 16, 0, Math.PI)),
          keep(new THREE.MeshBasicMaterial({ color: "#ff8a3a", transparent: true, opacity: 0.0, toneMapped: false })),
        );
        glow.position.set(x + fdx * 0.44, COUNTER_H + 0.01, z + fdz * 0.44);
        glow.rotation.y = face;
        sg.add(glow);
        fx.glow = glow;
        fx.seat = COUNTER_H + 0.005;
        break;
      }
      case Cell.Fryer: {
        steels[sec]!.push(at(box(1.0, 0.05, 1.0, 0.012), x, COUNTER_H - 0.025, z));
        darks[sec]!.push(at(new THREE.BoxGeometry(0.7, 0.03, 0.62), x, COUNTER_H + 0.003, z));
        const oil = new THREE.Mesh(
          keep(new THREE.PlaneGeometry(0.64, 0.56).rotateX(-Math.PI / 2)),
          keep(
            new THREE.MeshStandardMaterial({
              color: "#e0a830",
              roughness: 0.15,
              metalness: 0.1,
              emissive: "#6a3a08",
              emissiveIntensity: 0.2,
            }),
          ),
        );
        oil.position.set(x, COUNTER_H + 0.02, z);
        oil.rotation.y = face;
        sg.add(oil);
        fx.oil = oil;
        // La poignée du panier
        steels[sec]!.push(at(new THREE.BoxGeometry(0.04, 0.04, 0.3), x + fdx * 0.32, COUNTER_H + 0.06, z + fdz * 0.32, face));
        fx.seat = COUNTER_H + 0.0;
        break;
      }
      case Cell.Sink: {
        steels[sec]!.push(at(box(1.0, 0.05, 1.0, 0.012), x, COUNTER_H - 0.025, z));
        darks[sec]!.push(at(new THREE.BoxGeometry(0.74, 0.02, 0.62), x, COUNTER_H + 0.002, z));
        const water = new THREE.Mesh(
          keep(new THREE.PlaneGeometry(0.7, 0.58).rotateX(-Math.PI / 2)),
          keep(new THREE.MeshStandardMaterial({ color: "#8ec8e0", roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.7 })),
        );
        water.position.set(x, COUNTER_H + 0.01, z);
        water.rotation.y = face;
        sg.add(water);
        fx.water = water;
        // Le robinet, au fond
        const bx = x - fdx * 0.4;
        const bz = z - fdz * 0.4;
        steels[sec]!.push(at(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 10), bx, COUNTER_H + 0.16, bz));
        steels[sec]!.push(
          at(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 10).rotateX(Math.PI / 2), bx + fdx * 0.1, COUNTER_H + 0.31, bz + fdz * 0.1, 0),
        );
        fx.seat = COUNTER_H + 0.01;
        break;
      }
      case Cell.Rack: {
        // L'égouttoir : un cadre de fil, où les assiettes propres se rangent debout
        for (let n = 0; n < 6; n++) {
          const off = (n - 2.5) * 0.12;
          steels[sec]!.push(
            at(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 5), x + Math.cos(face) * off, COUNTER_H + 0.11, z - Math.sin(face) * off),
          );
        }
        steels[sec]!.push(at(new THREE.BoxGeometry(0.78, 0.02, 0.36), x, COUNTER_H + 0.01, z, face));
        fx.seat = COUNTER_H + 0.02;
        break;
      }
      case Cell.Pass: {
        // Le passe, le même dans toutes les cuisines et fait pour sauter aux yeux : un meuble rouge laqué à liseré d'or,
        // un dessus de cuivre, un portique de lampes chauffantes qui éclaire l'endroit où poser l'assiette (un anneau
        // doré qui respire), la sonnette, et devant, sur le sol, un tapis à chevrons qui pointe vers lui
        brassTops[sec]!.push(at(box(1.0, 0.05, 1.0, 0.012), x, COUNTER_H + 0.005, z));
        const side = Math.cos(face);
        const sideZ = -Math.sin(face);
        // La façade laquée, vers la salle de la cuisine
        passFronts[sec]!.push(at(box(0.9, COUNTER_H - 0.14, 0.03, 0.01), x + fdx * 0.48, (COUNTER_H - 0.05) / 2, z + fdz * 0.48, face));
        // Le portique : deux montants au fond, une traverse, deux lampes
        const bx = x - fdx * 0.36;
        const bz = z - fdz * 0.36;
        for (const k of [-1, 1])
          brassBits[sec]!.push(
            at(new THREE.CylinderGeometry(0.022, 0.022, 0.82, 10), bx + side * 0.42 * k, COUNTER_H + 0.41, bz + sideZ * 0.42 * k),
          );
        const bar = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 10).rotateZ(Math.PI / 2).rotateY(face);
        brassBits[sec]!.push(at(bar, bx, COUNTER_H + 0.82, bz));
        for (const k of [-0.22, 0.22]) {
          const lx = bx + side * k + fdx * 0.12;
          const lz = bz + sideZ * k + fdz * 0.12;
          passLamps[sec]!.push(at(new THREE.ConeGeometry(0.11, 0.13, 14, 1, true), lx, COUNTER_H + 0.74, lz));
          const bulb = new THREE.Mesh(keep(new THREE.SphereGeometry(0.045, 10, 8)), lampGlow);
          bulb.position.set(lx, COUNTER_H + 0.69, lz);
          sg.add(bulb);
          brassBits[sec]!.push(at(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 5), lx, COUNTER_H + 0.79, lz));
        }
        // L'anneau où poser l'assiette, lumineux
        const ring = new THREE.Mesh(keep(new THREE.RingGeometry(0.27, 0.34, 40).rotateX(-Math.PI / 2)), keep(passRing.clone()));
        ring.position.set(x + fdx * 0.04, COUNTER_H + 0.034, z + fdz * 0.04);
        ring.renderOrder = 2;
        sg.add(ring);
        fx.ring = ring;
        // La sonnette, dans un coin
        const bell = new THREE.Group();
        const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), brassMat);
        const foot = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 14)), darkMat);
        const knob = new THREE.Mesh(keep(new THREE.SphereGeometry(0.02, 8, 6)), brassMat);
        knob.position.y = 0.08;
        bell.add(dome, foot, knob);
        bell.position.set(x - fdx * 0.1 + side * 0.36, COUNTER_H + 0.04, z - fdz * 0.1 + sideZ * 0.36);
        sg.add(bell);
        fx.glow = dome;
        // Le tapis devant, sur la case où l'on se tient pour servir
        const mat = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.86, 0.7).rotateX(-Math.PI / 2)), passMatMat);
        mat.rotation.y = face;
        mat.position.set(x + fdx * 0.92, 0.006, z + fdz * 0.92);
        mat.renderOrder = 1;
        mat.receiveShadow = true;
        sg.add(mat);
        fx.mat = mat;
        fx.seat = COUNTER_H + 0.03;
        break;
      }
      case Cell.Return: {
        // Le retour : un passe-plat sombre où reviennent les assiettes
        darks[sec]!.push(at(box(0.8, 0.02, 0.8, 0.01), x, COUNTER_H + 0.0, z));
        steels[sec]!.push(at(new THREE.BoxGeometry(0.86, 0.4, 0.04), x - fdx * 0.44, COUNTER_H + 0.2, z - fdz * 0.44, face));
        fx.seat = COUNTER_H + 0.012;
        break;
      }
    }
  }
  // L'ombre douce au pied des meubles : sur chaque case de sol, un dégradé sombre le long des côtés qui touchent un
  // meuble ou un mur (comme la lumière qui passe moins dans les coins) ; une texture par combinaison de côtés
  const aoTex = new Map<number, THREE.CanvasTexture>();
  const aoGeos = new Map<string, THREE.BufferGeometry[]>();
  const blocks = (i: number, j: number) => {
    const c = k.cells[j]!;
    return c !== Cell.Void && !walkable(c) && k.section[j] === k.section[i];
  };
  for (let i = 0; i < k.cells.length; i++) {
    if (!walkable(k.cells[i]!)) continue;
    const x = i % k.W;
    const y = Math.floor(i / k.W);
    let mask = 0;
    if (y > 0 && blocks(i, i - k.W)) mask |= 1;
    if (y < k.H - 1 && blocks(i, i + k.W)) mask |= 2;
    if (x > 0 && blocks(i, i - 1)) mask |= 4;
    if (x < k.W - 1 && blocks(i, i + 1)) mask |= 8;
    if (!mask) continue;
    const [cx, cz] = cellCenter(k, i);
    const key = `${k.section[i]}:${mask}`;
    if (!aoGeos.has(key)) aoGeos.set(key, []);
    aoGeos.get(key)!.push(at(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), cx, 0.003, cz));
  }
  for (const [key, geos] of aoGeos) {
    const [sec, mask] = key.split(":").map(Number) as [number, number];
    let tex = aoTex.get(mask);
    if (!tex) {
      tex = canvasTexture(keep, 64, 64, (g, w, h) => {
        const edge = (x0: number, y0: number, x1: number, y1: number) => {
          const grad = g.createLinearGradient(x0, y0, x1, y1);
          grad.addColorStop(0, "rgba(20,12,6,0.55)");
          grad.addColorStop(1, "rgba(20,12,6,0)");
          g.fillStyle = grad;
          g.fillRect(0, 0, w, h);
        };
        // Le haut de la toile est le fond de la cuisine (−z)
        if (mask & 1) edge(0, 0, 0, h * 0.3);
        if (mask & 2) edge(0, h, 0, h * 0.7);
        if (mask & 4) edge(0, 0, w * 0.3, 0);
        if (mask & 8) edge(w, 0, w * 0.7, 0);
      });
      aoTex.set(mask, tex);
    }
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    keep(merged);
    const m = new THREE.Mesh(merged, keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })));
    m.renderOrder = 1;
    sections[sec]!.add(m);
  }

  // On fond tout ce qui ne bouge pas, par morceau et par matière
  const fused = (list: THREE.BufferGeometry[][], mat: THREE.Material, shadows: [boolean, boolean]) => {
    list.forEach((geos, s) => {
      if (geos.length === 0) return;
      const norm = geos.map((g) => (g.index ? g.toNonIndexed() : g));
      for (const g of norm) {
        if (!g.getAttribute("uv"))
          g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2));
        g.deleteAttribute("uv1");
      }
      const merged = mergeGeometries(norm, false);
      for (const g of geos) g.dispose();
      for (const g of norm) g.dispose();
      if (!merged) return;
      keep(merged);
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = shadows[0];
      m.receiveShadow = shadows[1];
      sections[s]!.add(m);
    });
  };
  // Le sol : chaque case reprend la texture entière (une case = un motif)
  fused(floors, floorMat, [false, true]);
  fused(ices, iceMat, [false, true]);
  fused(bodies, bodyMat, [true, true]);
  fused(tops, topMat, [true, true]);
  fused(darks, darkMat, [true, true]);
  fused(steels, steelMat, [true, true]);
  fused(woods, woodMat, [true, true]);
  fused(boardTops, keep(new THREE.MeshStandardMaterial({ color: "#f1dcaa", roughness: 0.75 })), [true, true]);
  fused(crates, crateMat, [true, true]);
  fused(bricks, brickMat, [true, true]);
  fused(brassTops, keep(new THREE.MeshStandardMaterial({ color: "#d9a850", roughness: 0.32, metalness: 0.8 })), [true, true]);
  fused(brassBits, brassMat, [true, false]);
  const metalTop = theme.top === "inox" || theme.top === "zinc";
  fused(
    trims,
    keep(
      new THREE.MeshStandardMaterial({
        color: metalTop ? "#d8dde2" : new THREE.Color(theme.body).multiplyScalar(0.55),
        roughness: metalTop ? 0.3 : 0.55,
        metalness: metalTop ? 0.75 : 0,
      }),
    ),
    [false, true],
  );
  fused(doors, keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(theme.body).multiplyScalar(1.18), roughness: 0.55 })), [
    false,
    true,
  ]);
  fused(
    passFronts,
    keep(
      new THREE.MeshStandardMaterial({ color: "#c0392b", roughness: 0.35, metalness: 0.1, emissive: "#5a0e08", emissiveIntensity: 0.35 }),
    ),
    [false, true],
  );
  fused(passLamps, keep(new THREE.MeshStandardMaterial({ color: "#1f3a34", roughness: 0.4, metalness: 0.5, side: THREE.DoubleSide })), [
    true,
    false,
  ]);
  if (walls.some((w) => w.length > 0)) {
    const wallMat = keep(new THREE.MeshStandardMaterial({ color: theme.wall ? "#d8cfc0" : "#8a6a48", roughness: 0.8 }));
    fused(walls, wallMat, [true, true]);
  }

  // Les murs du fond et des côtés (les cuisines en plein air n'en ont pas)
  if (theme.wall) {
    const tex = wallTexture(keep, theme.wall);
    tex.wrapS = THREE.RepeatWrapping;
    const backW = maxX - minX + 2;
    const back = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(backW, 2.8)),
      keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 })),
    );
    (back.material as THREE.MeshStandardMaterial).map!.repeat.set(backW, 1);
    back.position.set((minX + maxX) / 2, 1.4, minZ - 0.01);
    back.receiveShadow = true;
    root.add(back);
    // Les murs des côtés : bas (une cloison), pour ne rien cacher de la cuisine ; un rebord de bois dessus
    const sideMat = keep(new THREE.MeshStandardMaterial({ color: theme.body, roughness: 0.75 }));
    const trim = keep(new THREE.MeshStandardMaterial({ color: "#5a3a26", roughness: 0.6 }));
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(keep(new THREE.BoxGeometry(0.16, 1.0, k.H + 0.16)), sideMat);
      wall.position.set(side < 0 ? minX - 0.08 : maxX + 0.08, 0.5, 0);
      wall.castShadow = wall.receiveShadow = true;
      wall.name = side < 0 ? "mur-gauche" : "mur-droit";
      root.add(wall);
      const cap = new THREE.Mesh(keep(new THREE.BoxGeometry(0.22, 0.05, k.H + 0.22)), trim);
      cap.position.set(side < 0 ? minX - 0.08 : maxX + 0.08, 1.02, 0);
      cap.name = wall.name;
      root.add(cap);
    }
  }
  return { root, sections, stations, bounds: { minX, maxX, minZ, maxZ: k.H / 2 } };
}
