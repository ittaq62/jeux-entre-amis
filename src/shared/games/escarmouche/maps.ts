// Les cartes d'Escarmouche : Le Hameau (un village de pierre), La Gare de triage (wagons, quais, hangar), Le Port
// (conteneurs, portique), Le Col (un col enneigé : chalet, scierie, chapelle en ruine) et La Ville en ruines (immeubles
// éventrés, avenue encombrée, grand magasin sans toit).
// Chaque carte est symétrique par un demi-tour autour de son centre : ce que voit une équipe depuis sa base, l'autre le
// voit depuis la sienne. Une base de chaque côté, la zone au centre : les quatre modes s'y jouent.
//
// Tout ce qui arrête un pas ou une balle est une boîte. Le reste (toits, rails, feuillages…) n'est que du décor.

import type { Box, Mat } from "./world.ts";

export type MapId =
  "hameau" | "gare" | "port" | "col" | "ruines" | "desert" | "usine" | "aerodrome" | "carriere" | "vignoble" | "cloitre" | "fortin";
export const MAP_IDS: MapId[] = [
  "hameau",
  "gare",
  "port",
  "col",
  "ruines",
  "desert",
  "usine",
  "aerodrome",
  "carriere",
  "vignoble",
  "cloitre",
  "fortin",
];
/**
 * Les petites cartes, faites pour 2 à 4 joueurs : on s'y trouve vite. Une carte « au hasard » est tirée parmi elles
 * quand on est 4 au plus, parmi les grandes au-delà (l'hôte peut toujours en choisir une lui-même).
 */
export const SMALL_MAP_IDS: MapId[] = ["cloitre", "fortin"];
/** Jusqu'à combien de soldats (bots compris) une carte au hasard est une petite carte */
export const SMALL_MAP_MAX = 4;
export const isSmallMap = (id: MapId) => SMALL_MAP_IDS.includes(id);

export interface Spawn {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export type Decor =
  /** Un toit à deux pans, le faîte le long de `axis` (ses pignons dans la matière des murs) */
  | { k: "roof"; x0: number; z0: number; x1: number; z1: number; y: number; h: number; axis: "x" | "z"; m: Mat; wall?: Mat }
  /**
   * Une maison, pour l'habiller : ses ouvertures (encadrements, volets, portes ouvertes), ses angles, son soubassement,
   * sa corniche. `blind` : un bâtiment où l'on n'entre pas, aux fenêtres closes.
   */
  | { k: "house"; x0: number; z0: number; x1: number; z1: number; top: number; wall: Mat; open: Hole[]; blind?: boolean }
  /** Un wagon (ou un plat, s'il est bas) : roues, bogies, portes, tampons, échelle */
  | { k: "wagon"; x0: number; x1: number; z0: number; z1: number; h: number; m: Mat }
  /** Un conteneur maritime : sa couleur, et le bout où sont ses portes */
  | {
      k: "container";
      x0: number;
      z0: number;
      x1: number;
      z1: number;
      y0: number;
      y1: number;
      color: string;
      door: "x0" | "x1" | "z0" | "z1";
    }
  /** Le portique de déchargement : ses pieds, sa poutre, sa cabine, un conteneur pendu à ses câbles */
  | { k: "crane"; x: number; z: number; w: number; d: number; h: number }
  /** Le mur du quai, au-dessus de l'eau */
  | { k: "quay"; x0: number; x1: number; z: number; y0: number; y1: number }
  /** Un toit en pointe (clocher, beffroi) */
  | { k: "spire"; x0: number; z0: number; x1: number; z1: number; y: number; h: number; m: Mat }
  | { k: "tree"; x: number; z: number; h: number; r: number }
  /** Un sapin sous la neige */
  | { k: "pine"; x: number; z: number; h: number; r: number }
  /** Une voie ferrée le long de x */
  | { k: "rail"; x0: number; x1: number; z: number }
  | { k: "lamp"; x: number; z: number; h: number }
  /** Une tache au sol (herbe, ballast) : rien que l'image */
  | { k: "patch"; x0: number; z0: number; x1: number; z1: number; m: Mat }
  | { k: "water"; x0: number; z0: number; x1: number; z1: number; y: number }
  /** Une citerne couchée le long de x */
  | { k: "tank"; x0: number; x1: number; z: number; y: number; r: number }
  /** Un réservoir d'eau sur pieds */
  | { k: "tower"; x: number; z: number; y: number; r: number; h: number }
  /** Des barbelés */
  | { k: "wire"; x0: number; z0: number; x1: number; z1: number }
  /** Une horloge sur une façade : centre, direction vers où elle regarde */
  | { k: "clock"; x: number; y: number; z: number; nx: number; nz: number }
  /** Une voiture brûlée (ou un autobus, s'il est long) : ses roues, ses vitres crevées, sa couleur sous la suie */
  | { k: "car"; x0: number; z0: number; x1: number; z1: number; color: string; flip?: boolean }
  /** Un palmier : son stipe qui se courbe un peu, ses palmes en couronne */
  | { k: "palm"; x: number; z: number; h: number }
  /** Une toile tendue (l'auvent d'un souk) : rayée, un peu creusée, à la hauteur y */
  | { k: "awning"; x0: number; z0: number; x1: number; z1: number; y: number; color: string }
  /** Une cheminée d'usine : une colonne de brique qui s'amincit, cerclée de fer, et sa fumée */
  | { k: "chimney"; x: number; z: number; r: number; h: number }
  /** Un hangar voûté, en tôle ondulée, le long de x, ouvert aux deux bouts */
  | { k: "hangar"; x0: number; z0: number; x1: number; z1: number; h: number }
  /** Un avion garé : fuselage, ailes, dérive, hélice, verrière ; le nez vers `dir` */
  | { k: "plane"; x: number; z: number; dir: "+x" | "-x" | "+z" | "-z"; color: string; L: number; span: number }
  /** Une manche à air, rayée, au bout de son mât */
  | { k: "windsock"; x: number; z: number }
  /** Une ligne peinte au sol, en tirets, le long de x */
  | { k: "marks"; x0: number; x1: number; z: number; color: string }
  /** Un tapis roulant en pente, d'un point à un autre, sur ses pieds */
  | { k: "conveyor"; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
  /** Un rang de vigne le long de x : ses piquets, ses fils, son feuillage et ses grappes */
  | { k: "vines"; x0: number; x1: number; z: number }
  /** Des tonneaux couchés sur leur chantier, le long de x, le fond tourné vers ±z */
  | { k: "casks"; x0: number; x1: number; z: number }
  /** Une charrette, dans le sens de sa boîte la plus longue ; ses brancards du côté `front` (+1 : vers x1 ou z1) */
  | { k: "cart"; x0: number; z0: number; x1: number; z1: number; front: 1 | -1 }
  /** Un tonneau debout */
  | { k: "tun"; x: number; z: number }
  /** Une pile de grumes en pyramide, dans le sens de la boîte la plus longue, `n` grumes au rang du bas */
  | { k: "logs"; x0: number; z0: number; x1: number; z1: number; n: number; snow?: boolean }
  /** La scie de la scierie, sur son établi */
  | { k: "saw"; x0: number; z0: number; x1: number; z1: number }
  /** Un camion bâché (ou à benne, `kind`), la cabine du côté `front` */
  | { k: "truck"; x0: number; z0: number; x1: number; z1: number; front: 1 | -1; color: string; kind?: "benne" }
  /** Un étal du marché, ses cagettes de fruits et de légumes */
  | { k: "stall"; x0: number; z0: number; x1: number; z1: number }
  /** Un chariot à bagages chargé */
  | { k: "baggage"; x0: number; z0: number; x1: number; z1: number }
  /** Un abribus, ouvert du côté `front` (+1 : vers z1, ou x1 s'il est couché le long de z) */
  | { k: "shelter"; x0: number; z0: number; x1: number; z1: number; front: 1 | -1 }
  /** Un wagon-citerne sur sa voie, le long de x */
  | { k: "tankcar"; x0: number; x1: number; z: number; r: number; color: string }
  /** Un tram renversé sur le flanc (dans les boîtes d'une voiture : `flip`, le capot du côté x1 ou z1) */
  | { k: "tram"; x0: number; z0: number; x1: number; z1: number; color: string; flip?: boolean }
  /** Un wagonnet de mine chargé (dans les boîtes d'une voiture) */
  | { k: "minecart"; x0: number; z0: number; x1: number; z1: number; color: string }
  /** Un chariot élévateur (dans les boîtes d'une voiture : les fourches du côté du capot, `flip` comme une voiture) */
  | { k: "forklift"; x0: number; z0: number; x1: number; z1: number; color: string; flip?: boolean }
  /** Un mur pare-souffle en éléments de béton en T, haut de `h` */
  | { k: "twall"; x0: number; z0: number; x1: number; z1: number; h: number }
  /** Le concasseur : sa plate-forme (à `y`), sa trémie (hx0..hx1, hz0..hz1, jusqu'à `top`), l'escalier du côté `open` en z */
  | {
      k: "crusher";
      x0: number;
      z0: number;
      x1: number;
      z1: number;
      y: number;
      hx0: number;
      hz0: number;
      hx1: number;
      hz1: number;
      top: number;
      open: 1 | -1;
    }
  /** Un escalier d'acier, celui de gentleStairs (mêmes marches) */
  | { k: "steelstairs"; axis: "x" | "z"; end: number; dir: 1 | -1; c0: number; c1: number; y0: number; y1: number };

/** Une ouverture dans un mur : le long de `axis` de a0 à a1, le mur centré en `c`, l'extérieur du côté `out` */
export interface Hole {
  axis: "x" | "z";
  a0: number;
  a1: number;
  c: number;
  out: 1 | -1;
  y0: number;
  y1: number;
  kind: "door" | "win" | "big";
}

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface GameMap {
  id: MapId;
  name: string;
  blurb: string;
  boxes: Box[];
  decor: Decor[];
  bounds: { x0: number; z0: number; x1: number; z1: number };
  /** Les points d'apparition de chaque équipe (0 à l'ouest, 1 à l'est), et ceux du chacun pour soi */
  spawns: [Spawn[], Spawn[]];
  ffa: Spawn[];
  /** Le drapeau de chaque équipe, chez elle */
  flags: [{ x: number; y: number; z: number }, { x: number; y: number; z: number }];
  zone: { x: number; z: number; r: number };
  /** Les trois drapeaux de la conquête : A du côté ouest, B au centre, C du côté est */
  points: [Point3, Point3, Point3];
  /** Les deux dépôts du sabotage, du côté est (les bleus les défendent) */
  depots: [Point3, Point3];
  /** L'heure et le temps qu'il fait : seulement pour l'image (`midi` : le plein soleil du désert) */
  light: "soir" | "gris" | "aube" | "neige" | "midi";
  /** La mer, au nord, au-delà du quai (seulement pour l'image) */
  sea?: boolean;
}

export const MAP_NAMES: Record<MapId, { name: string; blurb: string }> = {
  hameau: {
    name: "Le Hameau",
    blurb: "Un village de pierre : la halle au centre, des ruelles, et des maisons à étage pour tirer d'en haut.",
  },
  gare: { name: "La Gare de triage", blurb: "Des wagons garés, un hangar, une passerelle au-dessus des voies : de longues lignes de tir." },
  col: {
    name: "Le Col",
    blurb: "Un col sous la neige : le chalet à étage, la scierie et ses grumes, la chapelle en ruine au milieu, des rochers et des sapins.",
  },
  ruines: {
    name: "La Ville en ruines",
    blurb:
      "Un centre-ville bombardé : des immeubles éventrés où l'on monte à l'étage, une avenue encombrée de voitures brûlées, le grand magasin sans toit, la place et sa fontaine.",
  },
  desert: {
    name: "Le Village du désert",
    blurb:
      "Des maisons d'enduit ocre sous le soleil de midi : le souk couvert de toiles, la grand-rue et sa tour de guet, la palmeraie et ses murets, le bassin de l'oasis au milieu. On monte sur les toits-terrasses.",
  },
  usine: {
    name: "L'Usine",
    blurb:
      "Des halles de brique au soleil couchant : la halle des machines au milieu et ses passerelles, le parc des citernes sous les tuyaux, le quai de chargement et ses remorques, les bureaux à étage et la grande cheminée qui fume.",
  },
  aerodrome: {
    name: "L'Aérodrome",
    blurb:
      "Un terrain d'aviation sous la bruine : le hangar voûté qu'on traverse autour d'un avion, l'atelier et son camion-citerne, l'aire et sa tour de contrôle vitrée, des avions garés dans leurs alvéoles de sacs de sable.",
  },
  carriere: {
    name: "La Carrière",
    blurb:
      "Une carrière de pierre en plein soleil : des gradins taillés où l'on monte pour tirer de haut, le fond de la fosse et son concasseur, une galerie de mine sous un massif de roche.",
  },
  cloitre: {
    name: "Le Cloître",
    blurb:
      "Une petite abbaye au soleil couchant, pour 2 à 4 joueurs : le jardin et sa fontaine entre les galeries à colonnes, deux clochers, la chapelle, la bibliothèque et le dortoir à étage, la cour des cuisines, le potager.",
  },
  fortin: {
    name: "Le Fortin",
    blurb:
      "Un petit fort de pierre sur un cap, au petit matin, pour 2 à 4 joueurs : la cour et son puits entre les remparts où l'on monte, deux portes, deux bastions, la poudrière ; dehors, les batteries de sacs de sable et le chemin du rivage, la mer au nord.",
  },
  vignoble: {
    name: "Le Vignoble",
    blurb:
      "Un domaine viticole au petit matin : la cour du château entre ses deux ailes à étage, l'allée de platanes, les rangs de vigne et la cabane du vigneron, le chai qu'on traverse entre les tonneaux.",
  },
  port: {
    name: "Le Port",
    blurb: "Des rangées de conteneurs, un entrepôt, la capitainerie et le grand portique au milieu : on grimpe, on contourne, on surprend.",
  },
};

/** Le regard (yaw) vers une direction : yaw 0 regarde vers -z */
export function yawToward(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

type Side = "n" | "s" | "e" | "w";
interface Opening {
  side: Side;
  /** Où commence l'ouverture le long du mur (x pour n et s, z pour e et w) */
  at: number;
  w: number;
  kind: "door" | "win" | "big";
  floor?: 0 | 1;
}

const WALL = 0.3;
/** Un étage : plancher du premier à 3 m, épais de 20 cm */
const STORY = 3;
const SLAB = 0.2;
const RISE = 0.29;
const RUN = 0.32;

class Builder {
  boxes: Box[] = [];
  decor: Decor[] = [];
  /** 1 : tel qu'écrit ; -1 : le demi-tour, pour l'autre moitié de la carte */
  s = 1;

  private tx(x: number) {
    return this.s * x;
  }
  private tz(z: number) {
    return this.s * z;
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: Mat) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3 || z1 - z0 < 1e-3) return;
    const a = this.tx(x0);
    const b = this.tx(x1);
    const c = this.tz(z0);
    const d = this.tz(z1);
    this.boxes.push({ x0: Math.min(a, b), y0, z0: Math.min(c, d), x1: Math.max(a, b), y1, z1: Math.max(c, d), m });
  }

  /** Un décor : ses coordonnées passent par le même demi-tour */
  add(d: Decor) {
    const s = this.s;
    if (s === 1) {
      this.decor.push(d);
      return;
    }
    const sx = (x: number) => -x;
    switch (d.k) {
      case "roof":
      case "spire":
      case "patch":
      case "water":
      case "wire":
      case "awning":
      case "hangar":
        this.decor.push({ ...d, x0: sx(d.x1), x1: sx(d.x0), z0: sx(d.z1), z1: sx(d.z0) });
        return;
      case "tree":
      case "pine":
      case "palm":
      case "chimney":
      case "windsock":
      case "lamp":
      case "tower":
        this.decor.push({ ...d, x: -d.x, z: -d.z });
        return;
      case "rail":
        this.decor.push({ ...d, x0: -d.x1, x1: -d.x0, z: -d.z });
        return;
      case "marks":
      case "vines":
      case "casks":
      case "tankcar":
        this.decor.push({ ...d, x0: -d.x1, x1: -d.x0, z: -d.z });
        return;
      case "cart":
      case "truck":
      case "shelter":
        this.decor.push({ ...d, x0: sx(d.x1), x1: sx(d.x0), z0: sx(d.z1), z1: sx(d.z0), front: d.front === 1 ? -1 : 1 });
        return;
      case "logs":
      case "saw":
      case "stall":
      case "baggage":
        this.decor.push({ ...d, x0: sx(d.x1), x1: sx(d.x0), z0: sx(d.z1), z1: sx(d.z0) });
        return;
      case "tun":
        this.decor.push({ ...d, x: -d.x, z: -d.z });
        return;
      case "conveyor":
        this.decor.push({ ...d, x0: -d.x0, z0: -d.z0, x1: -d.x1, z1: -d.z1 });
        return;
      case "plane": {
        const flip = { "+x": "-x", "-x": "+x", "+z": "-z", "-z": "+z" } as const;
        this.decor.push({ ...d, x: -d.x, z: -d.z, dir: flip[d.dir] });
        return;
      }
      case "tank":
        this.decor.push({ ...d, x0: -d.x1, x1: -d.x0, z: -d.z });
        return;
      case "clock":
        this.decor.push({ ...d, x: -d.x, z: -d.z, nx: -d.nx, nz: -d.nz });
        return;
      case "house":
        this.decor.push({
          ...d,
          x0: sx(d.x1),
          x1: sx(d.x0),
          z0: sx(d.z1),
          z1: sx(d.z0),
          open: d.open.map((h) => ({ ...h, a0: -h.a1, a1: -h.a0, c: -h.c, out: h.out === 1 ? -1 : 1 })),
        });
        return;
      case "wagon":
        this.decor.push({ ...d, x0: sx(d.x1), x1: sx(d.x0), z0: sx(d.z1), z1: sx(d.z0) });
        return;
      case "car":
      case "tram":
      case "forklift":
        // Le demi-tour met le capot de l'autre côté de la boîte
        this.decor.push({ ...d, x0: sx(d.x1), x1: sx(d.x0), z0: sx(d.z1), z1: sx(d.z0), flip: !d.flip });
        return;
      case "twall":
      case "minecart":
        this.decor.push({ ...d, x0: sx(d.x1), x1: sx(d.x0), z0: sx(d.z1), z1: sx(d.z0) });
        return;
      case "crusher":
        this.decor.push({
          ...d,
          x0: sx(d.x1),
          x1: sx(d.x0),
          z0: sx(d.z1),
          z1: sx(d.z0),
          hx0: sx(d.hx1),
          hx1: sx(d.hx0),
          hz0: sx(d.hz1),
          hz1: sx(d.hz0),
          open: d.open === 1 ? -1 : 1,
        });
        return;
      case "steelstairs":
        this.decor.push({ ...d, end: -d.end, dir: d.dir === 1 ? -1 : 1, c0: -d.c1, c1: -d.c0 });
        return;
      case "container": {
        const flip = { x0: "x1", x1: "x0", z0: "z1", z1: "z0" } as const;
        this.decor.push({ ...d, x0: sx(d.x1), x1: sx(d.x0), z0: sx(d.z1), z1: sx(d.z0), door: flip[d.door] });
        return;
      }
      case "crane":
        this.decor.push({ ...d, x: -d.x, z: -d.z });
        return;
      case "quay":
        this.decor.push({ ...d, x0: sx(d.x1), x1: sx(d.x0), z: -d.z });
        return;
    }
  }

  spawn(x: number, z: number, lookX: number, lookZ: number, y = 0): Spawn {
    const X = this.tx(x);
    const Z = this.tz(z);
    return { x: X, y, z: Z, yaw: yawToward(this.tx(lookX) - X, this.tz(lookZ) - Z) };
  }

  /**
   * Un mur le long de x (de x0 à x1, centré sur z) ou de z, percé de trous (portes, fenêtres). Le mur est coupé en
   * bandes verticales aux bords des trous ; chaque bande garde ce qui n'est pas troué.
   */
  wall(
    axis: "x" | "z",
    a0: number,
    a1: number,
    c: number,
    t: number,
    y0: number,
    y1: number,
    holes: { a: number; b: number; y0: number; y1: number }[],
    m: Mat,
  ) {
    const cuts = [...new Set([a0, a1, ...holes.flatMap((h) => [h.a, h.b])])].filter((v) => v >= a0 && v <= a1).sort((p, q) => p - q);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const p = cuts[k]!;
      const q = cuts[k + 1]!;
      const mid = (p + q) / 2;
      const over = holes.filter((h) => h.a <= mid && h.b >= mid).sort((u, v) => u.y0 - v.y0);
      let y = y0;
      for (const h of over) {
        if (h.y0 > y) this.wallPiece(axis, p, q, c, t, y, Math.min(h.y0, y1), m);
        y = Math.max(y, h.y1);
      }
      if (y < y1) this.wallPiece(axis, p, q, c, t, y, y1, m);
    }
  }

  private wallPiece(axis: "x" | "z", p: number, q: number, c: number, t: number, y0: number, y1: number, m: Mat) {
    if (axis === "x") this.box(p, y0, c - t / 2, q, y1, c + t / 2, m);
    else this.box(c - t / 2, y0, p, c + t / 2, y1, q, m);
  }

  /** Une dalle percée d'un trou rectangulaire (la cage d'escalier) */
  slab(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, hole: [number, number, number, number] | null, m: Mat) {
    if (!hole) return this.box(x0, y0, z0, x1, y1, z1, m);
    const [hx0, hz0, hx1, hz1] = hole;
    this.box(x0, y0, z0, hx0, y1, z1, m);
    this.box(hx1, y0, z0, x1, y1, z1, m);
    this.box(hx0, y0, z0, hx1, y1, hz0, m);
    this.box(hx0, y0, hz1, hx1, y1, z1, m);
  }

  /**
   * Un escalier plein : `axis` le sens de la montée, depuis `start` dans le sens `dir`, de y0 à y1, entre `c0` et `c1`
   * sur l'autre axe. Renvoie le rectangle qu'il occupe (x0, z0, x1, z1).
   */
  stairs(
    axis: "x" | "z",
    start: number,
    dir: 1 | -1,
    c0: number,
    c1: number,
    y0: number,
    y1: number,
    m: Mat,
  ): [number, number, number, number] {
    const n = Math.max(1, Math.round((y1 - y0) / RISE));
    const rise = (y1 - y0) / n;
    const end = start + dir * n * RUN;
    for (let i = 0; i < n; i++) {
      const from = start + dir * i * RUN;
      const lo = Math.min(from, end);
      const hi = Math.max(from, end);
      if (axis === "z") this.box(c0, y0, lo, c1, y0 + (i + 1) * rise, hi, m);
      else this.box(lo, y0, c0, hi, y0 + (i + 1) * rise, c1, m);
    }
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    return axis === "z" ? [c0, lo, c1, hi] : [lo, c0, hi, c1];
  }

  /**
   * Une maison où l'on entre : quatre murs percés de portes et de fenêtres, un étage (avec son escalier) si `floors`
   * vaut 2, un plafond et un toit.
   */
  house(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    o: {
      floors: 1 | 2;
      open: Opening[];
      /** L'escalier : le long de quel mur, d'où il part, dans quel sens il monte */
      stairs?: { axis: "x" | "z"; start: number; dir: 1 | -1; c0: number; c1: number };
      wall: Mat;
      roof: Mat;
      roofAxis: "x" | "z";
      height?: number;
      floorMat?: Mat;
    },
  ) {
    const top = o.height ?? (o.floors === 2 ? STORY * 2 + SLAB : 3.4);
    const holesFor = (side: Side) =>
      o.open
        .filter((p) => p.side === side)
        .map((p) => {
          const base = (p.floor ?? 0) === 1 ? STORY + SLAB : 0;
          const [lo, hi] = p.kind === "door" ? [0, 2.3] : p.kind === "big" ? [0, 3.6] : [1.05, 2.2];
          return { a: p.at, b: p.at + p.w, y0: base + lo, y1: base + hi };
        });
    // Les murs nord et sud couvrent toute la largeur, ceux de l'est et de l'ouest se glissent entre eux
    this.wall("x", x0, x1, z0 + WALL / 2, WALL, 0, top, holesFor("s"), o.wall);
    this.wall("x", x0, x1, z1 - WALL / 2, WALL, 0, top, holesFor("n"), o.wall);
    this.wall("z", z0 + WALL, z1 - WALL, x0 + WALL / 2, WALL, 0, top, holesFor("w"), o.wall);
    this.wall("z", z0 + WALL, z1 - WALL, x1 - WALL / 2, WALL, 0, top, holesFor("e"), o.wall);
    if (o.floors === 2 && o.stairs) {
      const st = o.stairs;
      const r = this.stairs(st.axis, st.start, st.dir, st.c0, st.c1, 0, STORY + SLAB, o.floorMat ?? "planche");
      // La cage d'escalier : tout le dessus de l'escalier, et un peu plus au pied pour la tête
      const pad = 0.4;
      const hole: [number, number, number, number] =
        st.axis === "z"
          ? [r[0], st.dir === 1 ? r[1] - pad : r[1], r[2], st.dir === 1 ? r[3] : r[3] + pad]
          : [st.dir === 1 ? r[0] - pad : r[0], r[1], st.dir === 1 ? r[2] : r[2] + pad, r[3]];
      this.slab(x0 + WALL, z0 + WALL, x1 - WALL, z1 - WALL, STORY, STORY + SLAB, hole, o.floorMat ?? "planche");
    }
    this.box(x0 - 0.1, top, z0 - 0.1, x1 + 0.1, top + 0.25, z1 + 0.1, o.roof);
    const span = o.roofAxis === "x" ? z1 - z0 : x1 - x0;
    this.add({
      k: "roof",
      x0: x0 - 0.35,
      z0: z0 - 0.35,
      x1: x1 + 0.35,
      z1: z1 + 0.35,
      y: top + 0.25,
      h: span * 0.42,
      axis: o.roofAxis,
      m: o.roof,
      wall: o.wall,
    });
    // L'habillage : chaque ouverture, du côté où elle donne
    const where: Record<Side, { axis: "x" | "z"; c: number; out: 1 | -1 }> = {
      s: { axis: "x", c: z0 + WALL / 2, out: -1 },
      n: { axis: "x", c: z1 - WALL / 2, out: 1 },
      w: { axis: "z", c: x0 + WALL / 2, out: -1 },
      e: { axis: "z", c: x1 - WALL / 2, out: 1 },
    };
    const open: Hole[] = (["n", "s", "e", "w"] as Side[]).flatMap((side) =>
      holesFor(side).map((h, i) => {
        const p = o.open.filter((q) => q.side === side)[i]!;
        return { ...where[side], a0: h.a, a1: h.b, y0: h.y0, y1: h.y1, kind: p.kind };
      }),
    );
    this.add({ k: "house", x0, z0, x1, z1, top: top + 0.25, wall: o.wall, open });
  }

  /** Un bâtiment plein, où l'on n'entre pas */
  block(x0: number, z0: number, x1: number, z1: number, h: number, m: Mat, roof?: { m: Mat; axis: "x" | "z" }) {
    this.box(x0, 0, z0, x1, h, z1, m);
    if (roof) {
      const span = roof.axis === "x" ? z1 - z0 : x1 - x0;
      this.add({
        k: "roof",
        x0: x0 - 0.35,
        z0: z0 - 0.35,
        x1: x1 + 0.35,
        z1: z1 + 0.35,
        y: h,
        h: span * 0.42,
        axis: roof.axis,
        m: roof.m,
        wall: m,
      });
      // Un bâtiment où l'on n'entre pas : ses fenêtres sont closes, on les dessine quand même
      this.add({ k: "house", x0, z0, x1, z1, top: h, wall: m, open: [], blind: true });
    }
  }

  crate(x: number, z: number, size = 1.2, h = size, y = 0) {
    this.box(x - size / 2, y, z - size / 2, x + size / 2, y + h, z + size / 2, "caisse");
  }

  sandbags(x0: number, z0: number, x1: number, z1: number, h = 1.1) {
    this.box(x0, 0, z0, x1, h, z1, "sacs");
  }

  /**
   * Un conteneur maritime de six mètres, couché le long de `axis`, à partir de (x, z), posé à `y` (sur un autre, on
   * en fait une pile) ; ses portes au bout le plus loin
   */
  container(x: number, z: number, axis: "x" | "z", color: string, y = 0) {
    const L = 6.06;
    const W = 2.44;
    const H = 2.59;
    const [x0, x1, z0, z1] = axis === "x" ? [x, x + L, z, z + W] : [x, x + W, z, z + L];
    this.box(x0, y, z0, x1, y + H, z1, "conteneur");
    this.add({ k: "container", x0, z0, x1, z1, y0: y, y1: y + H, color, door: axis === "x" ? "x1" : "z1" });
  }

  /** Un bidon d'essence, debout : il explose quand on tire dessus */
  barrel(x: number, z: number) {
    this.box(x - 0.3, 0, z - 0.3, x + 0.3, 0.95, z + 0.3, "bidon");
  }

  /** Un lampadaire : son poteau arrête les pas et les balles */
  lamp(x: number, z: number, h: number) {
    this.box(x - 0.1, 0, z - 0.1, x + 0.1, h, z + 0.1, "decor");
    this.add({ k: "lamp", x, z, h });
  }

  /** La manche à air, sur son mât */
  windsock(x: number, z: number) {
    this.box(x - 0.08, 0, z - 0.08, x + 0.08, 5, z + 0.08, "decor");
    this.add({ k: "windsock", x, z });
  }

  /** Des barbelés tendus d'un poteau à l'autre : on ne passe pas au travers (on fait le tour, ou on saute par-dessus) */
  wire(x0: number, z0: number, x1: number, z1: number) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.35));
    for (let k = 0; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n;
      const z = z0 + ((z1 - z0) * k) / n;
      this.box(x - 0.16, 0, z - 0.16, x + 0.16, 0.95, z + 0.16, "decor");
    }
    this.add({ k: "wire", x0, z0, x1, z1 });
  }

  /** Un sapin : son tronc arrête les balles, ses branches ne sont que du décor */
  pine(x: number, z: number, h = 8, r = 2.2) {
    this.box(x - 0.25, 0, z - 0.25, x + 0.25, h * 0.6, z + 0.25, "bois");
    this.add({ k: "pine", x, z, h, r });
  }

  tree(x: number, z: number, h = 7, r = 2.6) {
    // Le tronc dessiné fait de 0,3 à 0,42 m de rayon : sa boîte le suit, on ne s'enfonce pas dans l'écorce
    this.box(x - 0.34, 0, z - 0.34, x + 0.34, h * 0.55, z + 0.34, "bois");
    this.add({ k: "tree", x, z, h, r });
  }
}

/** Les murs invisibles du bord de la carte */
function fence(b: Builder, x0: number, z0: number, x1: number, z1: number) {
  b.box(x0 - 2, -1, z0 - 2, x0, 30, z1 + 2, "invisible");
  b.box(x1, -1, z0 - 2, x1 + 2, 30, z1 + 2, "invisible");
  b.box(x0, -1, z0 - 2, x1, 30, z0, "invisible");
  b.box(x0, -1, z1, x1, 30, z1 + 2, "invisible");
}

// ---------------------------------------------------------------------------
// Le Hameau
// ---------------------------------------------------------------------------

function hameauSide(b: Builder) {
  const west = b.s === 1;
  const crepi: Mat = west ? "crepi" : "crepi2";

  // La ferme, à la base : la grange, des bottes de foin, le puits, un muret
  b.house(-46, 8, -38, 18, {
    floors: 1,
    height: 5.2,
    open: [
      { side: "e", at: 11, w: 4, kind: "big" },
      { side: "s", at: -43, w: 1.4, kind: "door" },
    ],
    wall: "bois",
    roof: "tuile",
    roofAxis: "z",
  });
  b.box(-45.6, 0, 15.6, -43.2, 1.2, 17.6, "foin");
  b.box(-45.6, 1.2, 16.4, -44.4, 2.4, 17.6, "foin");
  b.block(-46, -30, -36, -21, 6.5, crepi, { m: "tuile", axis: "x" });
  b.box(-37, 0, -6.2, -35.8, 1.2, -3.8, "foin");
  b.box(-34.2, 0, 3.6, -33, 1.2, 6, "foin");
  b.box(-34.2, 1.2, 4.8, -33, 2.4, 6, "foin");
  b.box(-40.8, 0, -9.8, -39.2, 0.9, -8.2, "pierre");
  b.add({ k: "spire", x0: -41.1, z0: -10.1, x1: -38.9, z1: -7.9, y: 2.2, h: 1, m: "tuile" });
  b.box(-31.6, 0, -12, -31, 1.1, -3, "pierre");
  b.box(-31.6, 0, 3, -31, 1.1, 12, "pierre");
  b.add({ k: "patch", x0: -46, z0: -21, x1: -31, z1: 8, m: "herbe" });
  b.tree(-44, -15, 7.5, 2.8);

  // Les façades du bord : on n'y entre pas
  b.block(-31, 22, -20, 30, 7, crepi, { m: "tuile", axis: "x" });
  b.block(-20, 23, -8, 30, 8, "pierre", { m: "tuile", axis: "x" });
  b.block(-36, 18, -31, 30, 6, "pierre", { m: "tuile", axis: "z" });
  b.block(-46, 18, -36, 30, 5.5, "pierre", { m: "tuile", axis: "x" });
  b.block(-36, -30, -26, -23, 6, crepi, { m: "tuile", axis: "x" });
  b.block(-7, -30, -1, -26, 3.2, "pierre", { m: "tuile", axis: "x" });

  // L'église (de l'autre côté, la mairie et son beffroi, sur le même plan)
  b.block(-26, -30, -12, -22, 9, west ? "pierre" : "crepi2", { m: west ? "tuile" : "metal", axis: "x" });
  b.box(-12, 0, -30, -7, 15, -24.5, west ? "pierre" : "crepi2");
  b.add({ k: "spire", x0: -12.3, z0: -30.3, x1: -6.7, z1: -24.2, y: 15, h: west ? 7 : 3.2, m: west ? "metal" : "tuile" });
  b.add({ k: "clock", x: -9.5, y: 12.5, z: -24.45, nx: 0, nz: 1 });

  // Maison A, entre la rue haute et l'avenue : deux portes, des fenêtres à l'étage sur les deux rues et sur la place
  b.house(-28, 6, -18, 14, {
    floors: 2,
    open: [
      { side: "s", at: -25, w: 1.4, kind: "door" },
      { side: "n", at: -22, w: 1.4, kind: "door" },
      { side: "s", at: -21.5, w: 1.3, kind: "win" },
      { side: "s", at: -26.5, w: 1.3, kind: "win", floor: 1 },
      { side: "s", at: -22, w: 1.3, kind: "win", floor: 1 },
      { side: "n", at: -26, w: 1.3, kind: "win", floor: 1 },
      { side: "n", at: -21.6, w: 1.3, kind: "win", floor: 1 },
      { side: "e", at: 9.3, w: 1.3, kind: "win", floor: 1 },
    ],
    stairs: { axis: "z", start: 9.6, dir: 1, c0: -27.7, c1: -26.2 },
    wall: crepi,
    roof: "tuile",
    roofAxis: "x",
  });
  b.block(-18, 8.5, -12.5, 14, 3.6, "pierre");
  b.box(-18.1, 3.6, 8.4, -12.4, 3.85, 14.1, "tuile");

  // Maison B, entre l'avenue et la rue basse, et son jardin clos
  b.house(-22, -14, -12, -6, {
    floors: 2,
    open: [
      { side: "n", at: -16, w: 1.4, kind: "door" },
      { side: "s", at: -15, w: 1.4, kind: "door" },
      { side: "e", at: -11, w: 1.4, kind: "door" },
      { side: "n", at: -20.5, w: 1.3, kind: "win", floor: 1 },
      { side: "n", at: -15.5, w: 1.3, kind: "win", floor: 1 },
      { side: "s", at: -16, w: 1.3, kind: "win", floor: 1 },
      { side: "e", at: -10.6, w: 1.3, kind: "win", floor: 1 },
      { side: "w", at: -10.6, w: 1.3, kind: "win", floor: 1 },
    ],
    stairs: { axis: "x", start: -21.6, dir: 1, c0: -13.7, c1: -12.2 },
    wall: "pierre",
    roof: "tuile",
    roofAxis: "x",
  });
  b.box(-28, 0, -14, -27.6, 1.1, -6, "pierre");
  b.box(-27.6, 0, -6.4, -24.6, 1.1, -6, "pierre");
  b.box(-27.6, 0, -14, -22, 1.1, -13.6, "pierre");
  b.add({ k: "patch", x0: -27.6, z0: -13.6, x1: -22, z1: -6.4, m: "herbe" });
  b.tree(-25, -10, 6.5, 2.4);

  // L'avenue : une charrette, des caisses
  farmCart(b, -26, -1.5, -23, 0.3, 1, 1.3);
  b.crate(-17.6, 2.6);
  b.crate(-17.6, 3.8, 1.2, 2.4);
  b.sandbags(-21, -4.6, -18.6, -4);
  // Des bidons d'essence, à ne pas laisser près de soi
  b.barrel(-19.6, -5.4);
  b.barrel(-36.4, -2.6);
  b.barrel(-16.2, 5.6);

  // La rue haute : des tonneaux, une charrette ; la rue basse : un camion abandonné, des sacs de sable
  tun(b, -24, 18);
  tun(b, -23.15, 18.65);
  farmCart(b, -16, 19, -13, 20.5, -1, 1.4);
  b.box(-28, 0, -21, -22.5, 2.7, -18.6, "decor");
  b.box(-22.5, 0, -20.8, -20.6, 2.1, -18.8, "decor");
  b.add({ k: "truck", x0: -28, z0: -21, x1: -20.6, z1: -18.6, front: 1, color: "#5b6247" });
  b.sandbags(-18, -18.8, -15.6, -18.2);
  b.wire(-12, -19.6, -9, -19);

  // La place : le monument (de l'autre côté, une fontaine), un arbre, une fontaine devant la halle
  b.box(-5, 0, 14, -3, 2.6, 16, "pierre");
  b.tree(-9, 18, 8, 3);
  b.box(-11, 0, -1.3, -8.6, 0.8, 1.3, "pierre");
  b.add({ k: "water", x0: -10.8, z0: -1.1, x1: -8.8, z1: 1.1, y: 0.62 });
  b.lamp(-7, 10, 4.2);
  b.lamp(-12, -16, 4.2);
  b.add({ k: "patch", x0: -12, z0: 10, x1: -6, z1: 22, m: "terre" });
}

function hameau(): GameMap {
  const b = new Builder();
  b.box(-46, -1, -30, 46, 0, 30, "pave");
  fence(b, -46, -30, 46, 30);
  // La halle au centre : ses piliers, son toit, deux étals dessous
  for (const x of [-6, -2, 2, 6]) {
    for (const z of [-4.5, 4.5]) {
      const cx = x === -6 ? -5.75 : x === 6 ? 5.75 : x;
      const cz = z < 0 ? -4.25 : 4.25;
      b.box(cx - 0.25, 0, cz - 0.25, cx + 0.25, 4, cz + 0.25, "bois");
    }
  }
  b.box(-6.5, 4, -5, 6.5, 4.35, 5, "bois");
  b.add({ k: "roof", x0: -6.9, z0: -5.4, x1: 6.9, z1: 5.4, y: 4.35, h: 2.4, axis: "x", m: "tuile" });
  for (const x of [-3.5, 3.5]) {
    b.box(x - 1, 0, -1, x + 1, 0.9, 1, "decor");
    b.add({ k: "stall", x0: x - 1, z0: -1, x1: x + 1, z1: 1 });
  }

  const spawns: [Spawn[], Spawn[]] = [[], []];
  const ffa: Spawn[] = [];
  for (const s of [1, -1] as const) {
    b.s = s;
    hameauSide(b);
    const team = s === 1 ? 0 : 1;
    spawns[team] = [
      b.spawn(-44, -3, 0, -3),
      b.spawn(-44, 3, 0, 3),
      b.spawn(-41, -6, 0, -6),
      b.spawn(-41, 6, 0, 6),
      b.spawn(-36, -10, 0, -10),
      b.spawn(-36, 10, 0, 10),
      b.spawn(-39, -15, 0, -10),
    ];
    ffa.push(b.spawn(-43, 0, 0, 0), b.spawn(-25, 18, 0, 18), b.spawn(-25, -2, 0, 0), b.spawn(-16, -20, 0, -20), b.spawn(-24, 9, -24, 0));
    ffa.push(b.spawn(-17, -10, 0, -10), b.spawn(-35, 15, 0, 15));
  }
  b.s = 1;
  return {
    id: "hameau",
    ...MAP_NAMES.hameau,
    boxes: b.boxes,
    decor: b.decor,
    bounds: { x0: -46, z0: -30, x1: 46, z1: 30 },
    spawns,
    ffa,
    flags: [
      { x: -41, y: 0, z: 0 },
      { x: 41, y: 0, z: 0 },
    ],
    zone: { x: 0, z: 0, r: 6 },
    depots: [
      { x: 27, y: 0, z: 16 },
      { x: 24, y: 0, z: -9 },
    ],
    points: [
      { x: -22, y: 0, z: 16.5 },
      { x: 0, y: 0, z: 0 },
      { x: 22, y: 0, z: -16.5 },
    ],
    light: "soir",
  };
}

// ---------------------------------------------------------------------------
// La Gare de triage
// ---------------------------------------------------------------------------

/** Un wagon couvert garé sur sa voie (centre z), de x0 à x1 */
function boxcar(b: Builder, x0: number, x1: number, z: number, m: Mat = "wagon") {
  b.box(x0, 0, z - 1.5, x1, 3.8, z + 1.5, m);
  b.add({ k: "wagon", x0, x1, z0: z - 1.5, z1: z + 1.5, h: 3.8, m });
}

function gareSide(b: Builder) {
  const west = b.s === 1;
  // Le dépôt de la base, ouvert vers les voies : le drapeau y est à l'abri
  b.box(-50, 0, -10.3, -42, 6, -10, "beton");
  b.box(-50, 0, 10, -42, 6, 10.3, "beton");
  b.box(-50.2, 6, -10.6, -41.6, 6.3, 10.6, "metal");
  b.add({ k: "roof", x0: -50.4, z0: -10.8, x1: -41.4, z1: 10.8, y: 6.3, h: 1.4, axis: "z", m: "metal" });
  b.crate(-48.6, -8.4);
  b.crate(-48.6, -7.1, 1.2, 2.4);
  b.crate(-48.6, 8.4);
  b.crate(-43, 8.6, 1.3, 1.3);
  b.box(-50.4, 0, -30, -50, 3.4, 30, "beton");
  b.box(-50.3, 3.4, -10.3, -50, 6, 10.3, "beton");
  b.sandbags(-40.5, -3.2, -39.9, 3.2);

  // Le poste d'aiguillage : un étage tout vitré, au-dessus de la cour
  b.house(-36, 14, -30, 20, {
    floors: 2,
    open: [
      { side: "e", at: 14.7, w: 1.4, kind: "door" },
      { side: "s", at: -35.4, w: 1.6, kind: "win", floor: 1 },
      { side: "s", at: -32.6, w: 2, kind: "win", floor: 1 },
      { side: "e", at: 14.7, w: 1.6, kind: "win", floor: 1 },
      { side: "e", at: 17.3, w: 1.6, kind: "win", floor: 1 },
      { side: "w", at: 15.6, w: 2.6, kind: "win", floor: 1 },
      { side: "n", at: -34.6, w: 3, kind: "win", floor: 1 },
    ],
    stairs: { axis: "x", start: -35.7, dir: 1, c0: 18.2, c1: 19.7 },
    wall: west ? "pierre" : "crepi2",
    roof: "tuile",
    roofAxis: "x",
  });

  // Le hangar d'entretien : de grandes portes sur les voies, une locomotive dedans
  b.house(-30, -30, -14, -17, {
    floors: 1,
    height: 7,
    open: [
      { side: "n", at: -28, w: 4.4, kind: "big" },
      { side: "n", at: -20.4, w: 4.4, kind: "big" },
      { side: "e", at: -23.6, w: 1.4, kind: "door" },
      { side: "e", at: -27.5, w: 2.2, kind: "win" },
      { side: "w", at: -22, w: 1.4, kind: "door" },
    ],
    wall: "metal",
    roof: "metal",
    roofAxis: "x",
  });
  b.box(-27.4, 0, -25.2, -18.6, 3.6, -22.6, "rouille");
  b.crate(-16, -28.4);
  b.crate(-16, -27.1, 1.2, 2.4);
  b.crate(-28.4, -28.4, 1.2, 1.2);

  // Les wagons sur les voies
  boxcar(b, -30, -18, -6);
  b.box(-26, 0, 4.8, -14, 1.3, 7.2, "wagon2");
  b.add({ k: "wagon", x0: -26, x1: -14, z0: 4.8, z1: 7.2, h: 1.3, m: "wagon2" });
  b.crate(-20, 6, 1.4, 1.4, 1.3);
  boxcar(b, -38, -26, 12, "wagon2");
  b.box(-36, 0, -13.4, -24, 3.2, -10.6, "decor");
  b.add({ k: "tankcar", x0: -35.8, x1: -24.2, z: -12, r: 1.1, color: "#6a6e6c" });
  boxcar(b, -20, -8, 19);
  boxcar(b, -46, -38, 24, "wagon2");

  // Le château d'eau, des sacs de sable entre les voies, des barbelés
  b.box(-42.6, 0, -24.6, -41.4, 7, -23.4, "rouille");
  b.add({ k: "tower", x: -42, z: -24, y: 7, r: 2.2, h: 3.2 });
  b.sandbags(-12, -9.4, -9, -8.8);
  b.sandbags(-11, 8.8, -8, 9.4);
  b.wire(-36, 1.6, -32, 2.2);
  b.crate(-34, -1.5, 1.3, 1.3);
  b.crate(-9, 15.6, 1.2, 1.2);
  b.crate(-9, 22.4, 1.2, 2.2);
  // Des bidons d'essence : au dépôt, près de la citerne, entre les wagons
  b.barrel(-37.5, 4);
  b.barrel(-30, -14.4);
  b.barrel(-10.2, 14.4);

  // L'escalier de la passerelle (l'autre est son demi-tour)
  b.stairs("z", 26, -1, -1.5, 1.5, 0, 5.3, "metal");
  // Le mur du fond et la palissade du bord
  b.box(-50, 0, 29.6, 50, 3.4, 30, "beton");
  // Les voies : celles qui s'arrêtent au milieu continuent de l'autre côté (leur demi-tour)
  for (const [z, x0, x1] of [
    [-12, -50, 0],
    [-6, -50, 0],
    [6, -50, 0],
    [12, -50, 0],
    [19, -28, 0],
    [-19, -14, 0],
    [-24, -30, -14],
    [24, -50, -30],
  ] as const)
    b.add({ k: "rail", x0, x1, z });
  b.lamp(-38, -3.5, 6);
  b.lamp(-14, 9.5, 6);
  b.add({ k: "patch", x0: -50, z0: -16, x1: -42, z1: 16, m: "beton" });
}

function gare(): GameMap {
  const b = new Builder();
  b.box(-50, -1, -30, 50, 0, 30, "gravier");
  fence(b, -50, -30, 50, 30);
  // Le quai central sous son abri, et la passerelle qui enjambe les voies
  b.box(-9, 0, -2.5, 9, 0.4, 2.5, "beton");
  for (const x of [-7, 7]) b.box(x - 0.15, 0.4, -0.15, x + 0.15, 3.6, 0.15, "metal");
  b.box(-8, 3.6, -1.8, 8, 3.8, 1.8, "metal");
  b.box(-4.5, 0.4, -0.3, -2.5, 0.9, 0.3, "bois");
  b.box(2.5, 0.4, -0.3, 4.5, 0.9, 0.3, "bois");
  // Deux wagons couverts le long du quai, un de chaque côté : ils cachent le milieu des drapeaux A et C, d'où l'on
  // abattait en diagonale qui entrait dans le cercle
  boxcar(b, 2.5, 12.5, -6);
  boxcar(b, -12.5, -2.5, 6);
  b.box(-1.5, 5, -20.4, 1.5, 5.3, 20.4, "metal");
  b.box(-1.5, 5.3, -20.4, -1.35, 6.4, 20.4, "metal");
  b.box(1.35, 5.3, -20.4, 1.5, 6.4, 20.4, "metal");
  for (const z of [-16, -8, 8, 16]) b.box(-0.3, 0, z - 0.3, 0.3, 5, z + 0.3, "metal");

  const spawns: [Spawn[], Spawn[]] = [[], []];
  const ffa: Spawn[] = [];
  for (const s of [1, -1] as const) {
    b.s = s;
    gareSide(b);
    const team = s === 1 ? 0 : 1;
    spawns[team] = [
      b.spawn(-47, -5, 0, -5),
      b.spawn(-47, 5, 0, 5),
      b.spawn(-44, -7, 0, -7),
      b.spawn(-44, 7, 0, 7),
      b.spawn(-40, -8, 0, -8),
      b.spawn(-40, 8, 0, 8),
      b.spawn(-45, 0, 0, 0),
    ];
    ffa.push(b.spawn(-46, 0, 0, 0), b.spawn(-33, 16, 0, 16), b.spawn(-22, -22, -22, 0), b.spawn(-24, 9, 0, 9), b.spawn(-12, -3, 0, -3));
    ffa.push(b.spawn(-30, -9, 0, -9), b.spawn(-14, 26, 0, 26));
  }
  b.s = 1;
  return {
    id: "gare",
    ...MAP_NAMES.gare,
    boxes: b.boxes,
    decor: b.decor,
    bounds: { x0: -50, z0: -30, x1: 50, z1: 30 },
    spawns,
    ffa,
    flags: [
      { x: -46, y: 0, z: 0 },
      { x: 46, y: 0, z: 0 },
    ],
    zone: { x: 0, z: 0, r: 6 },
    depots: [
      { x: 24, y: 0, z: 15 },
      { x: 27, y: 0, z: -16 },
    ],
    points: [
      { x: -20, y: 0, z: 12.5 },
      { x: 0, y: 0.4, z: 0 },
      { x: 20, y: 0, z: -12.5 },
    ],
    light: "gris",
  };
}

// ---------------------------------------------------------------------------
// Le Port
// ---------------------------------------------------------------------------

const RED = "#9c3326";
const BLUE = "#2c5a8a";
const GREEN = "#3f6b3a";
const ORANGE = "#c4682a";
const GREY = "#7d8186";
const SAND = "#b39257";

function portSide(b: Builder) {
  // La base : un hangar ouvert vers les quais, ses caisses, des sacs de sable devant
  b.box(-48, 0, -10.3, -40, 6, -10, "beton");
  b.box(-48, 0, 10, -40, 6, 10.3, "beton");
  b.box(-48.2, 6, -10.6, -39.6, 6.3, 10.6, "metal");
  b.add({ k: "roof", x0: -48.4, z0: -10.8, x1: -39.4, z1: 10.8, y: 6.3, h: 1.4, axis: "z", m: "metal" });
  b.crate(-47, -8.6);
  b.crate(-47, -7.3, 1.2, 2.4);
  b.crate(-47, 8.6);
  b.crate(-41.4, 8.8, 1.3, 1.3);
  b.sandbags(-37.6, -3, -37, 3);

  // La capitainerie : un étage vitré au-dessus des quais, l'escalier à l'intérieur
  b.house(-30, 16, -24, 22, {
    floors: 2,
    open: [
      { side: "e", at: 16.7, w: 1.4, kind: "door" },
      { side: "s", at: -29.4, w: 1.6, kind: "win", floor: 1 },
      { side: "s", at: -26.6, w: 2, kind: "win", floor: 1 },
      { side: "e", at: 16.7, w: 1.6, kind: "win", floor: 1 },
      { side: "e", at: 19.3, w: 1.6, kind: "win", floor: 1 },
      { side: "w", at: 17.6, w: 2.6, kind: "win", floor: 1 },
      { side: "n", at: -28.6, w: 3, kind: "win", floor: 1 },
    ],
    stairs: { axis: "x", start: -29.7, dir: 1, c0: 20.2, c1: 21.7 },
    wall: "beton",
    roof: "metal",
    roofAxis: "x",
  });

  // L'entrepôt : deux grandes portes vers les conteneurs, une porte de chaque côté
  b.house(-30, -26, -16, -17, {
    floors: 1,
    height: 7,
    open: [
      { side: "n", at: -28, w: 4.4, kind: "big" },
      { side: "n", at: -21, w: 4.4, kind: "big" },
      { side: "e", at: -22.6, w: 1.4, kind: "door" },
      { side: "w", at: -21, w: 1.4, kind: "door" },
      { side: "s", at: -24, w: 2.2, kind: "win" },
    ],
    wall: "metal",
    roof: "metal",
    roofAxis: "x",
  });
  b.crate(-27.6, -24.2);
  b.crate(-27.6, -22.9, 1.2, 2.4);
  b.crate(-18.4, -24.2, 1.3, 1.3);
  logPile(b, -24.6, -24.6, -20.6, -22.8, 3);

  // Les conteneurs : des rangées, des piles, quelques caisses pour grimper dessus
  b.container(-36, 6, "x", RED);
  b.container(-22, 9, "x", BLUE);
  b.container(-22, 9, "x", ORANGE, 2.59);
  b.container(-14, 13, "z", GREEN);
  b.container(-34, -11, "x", GREY);
  b.crate(-27.2, -9.8);
  b.container(-20, -8, "x", SAND);
  b.crate(-13.2, -6.8);
  b.container(-40, -24, "z", BLUE);
  b.container(-8.5, 20, "x", RED);
  b.container(-37.4, 13, "x", GREEN);
  b.container(-37.4, 13, "x", GREY, 2.59);

  // Le quai au nord : sa bordure, ses bittes d'amarrage
  b.box(-48, 0, 29.4, 0, 0.25, 30, "beton");
  for (const x of [-44, -34, -24, -14, -4]) b.box(x - 0.2, 0, 28.6, x + 0.2, 0.6, 29, "metal");

  // Des bidons, des sacs de sable, des caisses, des projecteurs
  b.barrel(-26, 4.6);
  b.barrel(-10.5, -12);
  b.barrel(-33, -14.5);
  b.sandbags(-12, 2.4, -9.6, 3);
  b.crate(-24, 12.6);
  b.crate(-16, 1.4, 1.3, 1.3);
  b.lamp(-34, 0.6, 8);
  b.lamp(-12, 8.4, 8);
}

function port(): GameMap {
  const b = new Builder();
  b.box(-48, -1, -30, 48, 0, 30, "beton");
  fence(b, -48, -30, 48, 30);
  // Le grand portique au milieu : quatre pieds, deux poutres, ses rails ; deux conteneurs dans la zone
  for (const [x, z] of [
    [-7, -5],
    [7, -5],
    [-7, 5],
    [7, 5],
  ] as const)
    b.box(x - 0.45, 0, z - 0.45, x + 0.45, 16, z + 0.45, "metal");
  b.box(-8, 16, -5.6, 8, 17, -4.4, "metal");
  b.box(-8, 16, 4.4, 8, 17, 5.6, "metal");
  b.add({ k: "crane", x: 0, z: 0, w: 14, d: 10, h: 16 });
  b.add({ k: "rail", x0: -26, x1: 26, z: -5 });
  b.add({ k: "rail", x0: -26, x1: 26, z: 5 });
  // Deux conteneurs garés sous le portique, décalés de part et d'autre du drapeau : ils coupent la vue d'un bout du quai
  // à l'autre. Sans eux (il n'y avait là que deux caisses), à armes égales, celui qui entrait dans le cercle du milieu
  // tombait aussitôt, et le drapeau B restait neutre
  b.container(-3.66, 0, "z", ORANGE);
  b.container(1.22, -6.06, "z", GREEN);
  // La mer au nord, au pied du mur du quai
  b.add({ k: "water", x0: -300, z0: 30, x1: 300, z1: 320, y: -1.3 });
  b.add({ k: "quay", x0: -48, x1: 48, z: 30, y0: -2.5, y1: 0 });

  const spawns: [Spawn[], Spawn[]] = [[], []];
  const ffa: Spawn[] = [];
  for (const s of [1, -1] as const) {
    b.s = s;
    portSide(b);
    const team = s === 1 ? 0 : 1;
    spawns[team] = [
      b.spawn(-46, -4, 0, -4),
      b.spawn(-46, 4, 0, 4),
      b.spawn(-43, -7, 0, -7),
      b.spawn(-43, 7, 0, 7),
      b.spawn(-41, -3, 0, -3),
      b.spawn(-41, 3, 0, 3),
      b.spawn(-45, 0, 0, 0),
    ];
    ffa.push(b.spawn(-44, 0, 0, 0), b.spawn(-26, 26, 0, 26), b.spawn(-23, -14, 0, -14), b.spawn(-8, -20, 0, -20), b.spawn(-20, 2, 0, 0));
    ffa.push(b.spawn(-35, -18, 0, -18), b.spawn(-6, 15, 0, 15));
  }
  b.s = 1;
  return {
    id: "port",
    ...MAP_NAMES.port,
    boxes: b.boxes,
    decor: b.decor,
    bounds: { x0: -48, z0: -30, x1: 48, z1: 30 },
    spawns,
    ffa,
    flags: [
      { x: -44, y: 0, z: 0 },
      { x: 44, y: 0, z: 0 },
    ],
    zone: { x: 0, z: 0, r: 6 },
    depots: [
      { x: 27, y: 0, z: 20 },
      { x: 28, y: 0, z: -14 },
    ],
    points: [
      { x: -25, y: 0, z: -2 },
      { x: 0, y: 0, z: 0 },
      { x: 25, y: 0, z: 2 },
    ],
    light: "aube",
    sea: true,
  };
}

// ---------------------------------------------------------------------------
// Le Col
// ---------------------------------------------------------------------------

function colSide(b: Builder) {
  // La base : une cabane de rondins fermée, une palissade, des sacs de sable et une congère devant
  b.block(-47.5, -15.5, -41.5, -11, 3.2, "bois", { m: "neige", axis: "x" });
  b.box(-47.7, 0, 11.5, -40.5, 1.6, 11.8, "bois");
  b.crate(-46.8, 9.6);
  b.crate(-45.4, 9.7, 1.2, 2.4);
  b.sandbags(-37.6, -3.5, -37, 3.5);
  b.box(-36.4, 0, 6.5, -33.4, 0.9, 7.6, "neige");
  b.lamp(-38.5, -7, 5);

  // Le chalet : deux niveaux de rondins, l'escalier le long du mur nord, des fenêtres sur la vallée
  b.house(-31, 14, -23, 21, {
    floors: 2,
    open: [
      { side: "s", at: -28.6, w: 1.4, kind: "door" },
      { side: "e", at: 15.6, w: 1.3, kind: "door" },
      { side: "s", at: -25.6, w: 1.4, kind: "win" },
      { side: "w", at: 15.4, w: 1.4, kind: "win" },
      { side: "s", at: -29.8, w: 1.5, kind: "win", floor: 1 },
      { side: "s", at: -26.4, w: 1.6, kind: "win", floor: 1 },
      { side: "e", at: 16.2, w: 1.6, kind: "win", floor: 1 },
      { side: "w", at: 16.4, w: 1.6, kind: "win", floor: 1 },
    ],
    stairs: { axis: "x", start: -30.6, dir: 1, c0: 19.2, c1: 20.7 },
    wall: "bois",
    roof: "neige",
    roofAxis: "x",
  });

  // La scierie : un toit sur poteaux, les grumes empilées, la scie, des caisses
  for (const [x, z] of [
    [-30, -24],
    [-18.3, -24],
    [-30, -17.3],
    [-18.3, -17.3],
  ] as const)
    b.box(x, 0, z, x + 0.3, 4, z + 0.3, "bois");
  b.box(-30.3, 4, -24.3, -18, 4.2, -17, "planche");
  b.add({ k: "roof", x0: -30.6, z0: -24.6, x1: -17.7, z1: -16.7, y: 4.2, h: 1.6, axis: "x", m: "neige" });
  logPile(b, -28, -23.2, -22, -21.6, 3);
  b.box(-25.4, 0, -19.6, -21.2, 0.9, -18.7, "decor");
  b.add({ k: "saw", x0: -25.4, z0: -19.6, x1: -21.2, z1: -18.7 });
  b.crate(-20, -22.6);
  b.crate(-19.4, -20.4, 1.2, 2.4);
  // Des grumes dehors, sur le chemin : un abri bas
  logPile(b, -14, -12.2, -9.2, -10.8, 2, true);

  // La chapelle : le clocher, plein, et son toit en pointe
  b.block(-7, 20, -2.6, 24.4, 8, "pierre");
  b.add({ k: "spire", x0: -7.3, z0: 19.7, x1: -2.3, z1: 24.7, y: 8, h: 4, m: "neige" });

  // Le milieu : les murs bas d'une chapelle en ruine, ouverts de chaque côté (l'autre moitié par le demi-tour)
  b.box(-5, 0, -4.5, -4.6, 2.4, -1.2, "pierre");
  b.box(-5, 0, 1.2, -4.6, 1.4, 4.5, "pierre");
  b.box(-4.6, 0, -4.5, -1.4, 1.8, -4.1, "pierre");
  b.box(1.6, 0, -4.5, 4.6, 1.1, -4.1, "pierre");

  // Des rochers, des congères, des barrières de bois : de quoi se mettre à l'abri
  b.box(-20, 0, 2, -17.5, 1.6, 4.2, "pierre");
  b.box(-19.2, 1.6, 2.5, -18, 2.3, 3.6, "pierre");
  b.box(-36, 0, 18, -33, 1.3, 21, "pierre");
  b.box(-10, 0, -24, -6.5, 2, -21, "pierre");
  b.box(-26, 0, 2, -23, 0.9, 3, "neige");
  b.box(-9, 0, 6, -6, 1, 7, "neige");
  b.box(-33, 0, -6, -30.5, 0.85, -5, "neige");
  b.box(-40, 0, 16, -33, 0.9, 16.2, "bois");
  b.box(-22, 0, -8, -16, 0.9, -7.8, "bois");

  // Les sapins, l'étang gelé, les bidons, une caisse, un lampadaire
  for (const [x, z, h] of [
    [-37, -21, 9],
    [-41, 24, 8],
    [-17, 23, 10],
    [-13, -4, 7],
    [-23.5, -12.5, 8],
    [-44, 19, 7],
    [-27, 27, 9],
    [-34, -27, 8],
  ] as const)
    b.pine(x, z, h);
  b.add({ k: "patch", x0: -20, z0: 8, x1: -12, z1: 13, m: "glace" });
  b.barrel(-26, 7);
  b.barrel(-13.5, -14.6);
  b.barrel(-34, 10);
  b.crate(-16, 4.6);
  b.lamp(-14, 9.6, 5);
}

function col(): GameMap {
  const b = new Builder();
  b.box(-48, -1, -30, 48, 0, 30, "neige");
  fence(b, -48, -30, 48, 30);
  const spawns: [Spawn[], Spawn[]] = [[], []];
  const ffa: Spawn[] = [];
  for (const s of [1, -1] as const) {
    b.s = s;
    colSide(b);
    const team = s === 1 ? 0 : 1;
    spawns[team] = [
      b.spawn(-46, -4, 0, -4),
      b.spawn(-46, 4, 0, 4),
      b.spawn(-43, -7, 0, -7),
      b.spawn(-43, 7, 0, 7),
      b.spawn(-41, -3, 0, -3),
      b.spawn(-41, 3, 0, 3),
      b.spawn(-45, 0, 0, 0),
    ];
    ffa.push(
      b.spawn(-44, 0, 0, 0),
      b.spawn(-21.5, 9.5, 0, 9.5),
      b.spawn(-22, -14, 0, -14),
      b.spawn(-9, -18, 0, -18),
      b.spawn(-12, 2, 0, 0),
    );
    ffa.push(b.spawn(-35, -14, 0, -14), b.spawn(-6, 15, 0, 15));
  }
  b.s = 1;
  return {
    id: "col",
    ...MAP_NAMES.col,
    boxes: b.boxes,
    decor: b.decor,
    bounds: { x0: -48, z0: -30, x1: 48, z1: 30 },
    spawns,
    ffa,
    flags: [
      { x: -44, y: 0, z: 0 },
      { x: 44, y: 0, z: 0 },
    ],
    zone: { x: 0, z: 0, r: 6 },
    depots: [
      { x: 27, y: 0, z: 20 },
      { x: 30, y: 0, z: -23 },
    ],
    points: [
      { x: -24, y: 0, z: -4 },
      { x: 0, y: 0, z: 0 },
      { x: 24, y: 0, z: 4 },
    ],
    light: "neige",
  };
}

// ---------------------------------------------------------------------------
// La Ville en ruines
// ---------------------------------------------------------------------------

/** Un nombre entre 0 et 1, toujours le même pour les mêmes entrées (les deux moitiés de la carte sont identiques) */
function ruinHash(a: number, b: number): number {
  const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

/**
 * Un immeuble éventré, où l'on entre : ses murs coupés en tronçons de hauteurs inégales (entre `lo` et `hi` : le haut
 * s'est effondré), percés de portes, de fenêtres et de brèches ; sans toit. Avec `stairs`, un étage à 3 m, ouvert au
 * ciel, d'où l'on tire par-dessus les murs les plus bas.
 */
function ruin(
  b: Builder,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  o: {
    open: Opening[];
    lo: number;
    hi: number;
    wall: Mat;
    seed: number;
    stairs?: { axis: "x" | "z"; start: number; dir: 1 | -1; c0: number; c1: number };
  },
) {
  const holesFor = (side: Side) =>
    o.open
      .filter((p) => p.side === side)
      .map((p) => {
        const base = (p.floor ?? 0) === 1 ? STORY + SLAB : 0;
        const [lo, hi] = p.kind === "door" ? [0, 2.3] : p.kind === "big" ? [0, 3.6] : [1.05, 2.2];
        // Les portes d'une ruine ont perdu leur chambranle : 1,8 m au moins (on ne s'y accroche pas en passant)
        const grow = p.kind === "door" ? Math.max(0, 1.8 - p.w) / 2 : 0;
        return { a: p.at - grow, b: p.at + p.w + grow, y0: base + lo, y1: base + hi };
      });
  const broken = (
    axis: "x" | "z",
    a0: number,
    a1: number,
    c: number,
    holes: { a: number; b: number; y0: number; y1: number }[],
    k0: number,
  ) => {
    let a = a0;
    let k = k0;
    while (a < a1 - 0.01) {
      const len = Math.min(a1 - a, 1.1 + ruinHash(o.seed, k) * 1.6);
      // Pas de tronçon trop court au bout
      const end = a1 - (a + len) < 0.6 ? a1 : a + len;
      const top = o.lo + ruinHash(o.seed + 7, k) * (o.hi - o.lo);
      const cut = holes.filter((h) => h.b > a && h.a < end).map((h) => ({ ...h, a: Math.max(h.a, a), b: Math.min(h.b, end) }));
      b.wall(axis, a, end, c, WALL, 0, top, cut, o.wall);
      a = end;
      k++;
    }
  };
  broken("x", x0, x1, z0 + WALL / 2, holesFor("s"), 0);
  broken("x", x0, x1, z1 - WALL / 2, holesFor("n"), 20);
  broken("z", z0 + WALL, z1 - WALL, x0 + WALL / 2, holesFor("w"), 40);
  broken("z", z0 + WALL, z1 - WALL, x1 - WALL / 2, holesFor("e"), 60);
  if (o.stairs) {
    const st = o.stairs;
    const r = b.stairs(st.axis, st.start, st.dir, st.c0, st.c1, 0, STORY + SLAB, "beton");
    const pad = 0.4;
    const hole: [number, number, number, number] =
      st.axis === "z"
        ? [r[0], st.dir === 1 ? r[1] - pad : r[1], r[2], st.dir === 1 ? r[3] : r[3] + pad]
        : [st.dir === 1 ? r[0] - pad : r[0], r[1], st.dir === 1 ? r[2] : r[2] + pad, r[3]];
    b.slab(x0 + WALL, z0 + WALL, x1 - WALL, z1 - WALL, STORY, STORY + SLAB, hole, "beton");
  }
}

/** Une voiture brûlée (de x0 à x1, de z0 à z1, couchée le long du plus grand côté) : sa caisse et son habitacle arrêtent les balles */
/** Des tonneaux couchés sur leur chantier : ils arrêtent les pas et les balles jusqu'à la hanche */
function caskRack(b: Builder, x0: number, x1: number, z: number) {
  b.box(x0, 0, z - 0.6, x1, 1.08, z + 0.6, "decor");
  b.add({ k: "casks", x0, x1, z });
}

/** Un tonneau debout */
function tun(b: Builder, x: number, z: number) {
  b.box(x - 0.35, 0, z - 0.35, x + 0.35, 0.98, z + 0.35, "decor");
  b.add({ k: "tun", x, z });
}

/** Une charrette : on s'abrite derrière ; les brancards (côté `front`) ne sont que du décor */
function farmCart(b: Builder, x0: number, z0: number, x1: number, z1: number, front: 1 | -1, h = 1.15) {
  b.box(x0, 0, z0, x1, h, z1, "decor");
  b.add({ k: "cart", x0, z0, x1, z1, front });
}

/**
 * Une pile de grumes : `n` au rang du bas, une de moins à chaque rang ; chaque rang arrête les pas et les balles (une
 * marche trop haute pour qu'on y monte sans sauter)
 */
function logPile(b: Builder, x0: number, z0: number, x1: number, z1: number, n: number, snow = false) {
  const alongX = x1 - x0 >= z1 - z0;
  const W = alongX ? z1 - z0 : x1 - x0;
  const c = alongX ? (z0 + z1) / 2 : (x0 + x1) / 2;
  const dd = W / n;
  for (let k = 0; k < n; k++) {
    const half = ((n - k) * dd) / 2;
    const y0 = k * dd * 0.866;
    const y1 = k === n - 1 ? y0 + dd : (k + 1) * dd * 0.866;
    if (alongX) b.box(x0, y0, c - half, x1, y1, c + half, "decor");
    else b.box(c - half, y0, z0, c + half, y1, z1, "decor");
  }
  b.add({ k: "logs", x0, z0, x1, z1, n, snow });
}

/** Les boîtes d'une voiture : la caisse (0,95 m), l'habitacle (1,45 m) un peu en arrière du milieu */
function carBoxes(b: Builder, x0: number, z0: number, x1: number, z1: number) {
  const alongX = x1 - x0 >= z1 - z0;
  const inset = 0.12;
  b.box(x0, 0, z0, x1, 0.95, z1, "decor");
  const L = alongX ? x1 - x0 : z1 - z0;
  const c0 = L * 0.32;
  const c1 = L * 0.8;
  if (alongX) b.box(x0 + c0, 0.95, z0 + inset, x0 + c1, 1.45, z1 - inset, "decor");
  else b.box(x0 + inset, 0.95, z0 + c0, x1 - inset, 1.45, z0 + c1, "decor");
}

function car(b: Builder, x0: number, z0: number, x1: number, z1: number, color: string) {
  carBoxes(b, x0, z0, x1, z1);
  b.add({ k: "car", x0, z0, x1, z1, color });
}

/** Un chariot élévateur, dans les boîtes d'une voiture */
function forkliftAt(b: Builder, x0: number, z0: number, x1: number, z1: number, color: string) {
  carBoxes(b, x0, z0, x1, z1);
  b.add({ k: "forklift", x0, z0, x1, z1, color });
}

/** Un tram renversé, dans les boîtes d'une voiture */
function tramWreck(b: Builder, x0: number, z0: number, x1: number, z1: number, color: string) {
  carBoxes(b, x0, z0, x1, z1);
  b.add({ k: "tram", x0, z0, x1, z1, color });
}

/** Un tas de gravats : des blocs de béton éboulés, de plus en plus petits vers le haut */
function rubble(b: Builder, x: number, z: number, r: number, h: number, seed: number) {
  for (let k = 0; k < 3; k++) {
    const rr = r * (1 - k * 0.3);
    const dx = (ruinHash(seed, k) - 0.5) * r * 0.5;
    const dz = (ruinHash(seed + 3, k) - 0.5) * r * 0.5;
    b.box(x + dx - rr, h * k * 0.34, z + dz - rr * 0.8, x + dx + rr, h * (k + 1) * 0.34, z + dz + rr * 0.8, "beton");
  }
}

function ruinesSide(b: Builder) {
  // Les façades du bord, au nord et au sud : des immeubles debout (on n'y entre pas) et des pans effondrés
  b.block(-48, 25, -37, 30, 12, "crepi", { m: "tuile", axis: "x" });
  b.box(-37, 0, 26, -31, 8.5, 30, "beton");
  b.box(-31, 0, 26.6, -27, 5.2, 30, "beton");
  b.box(-27, 0, 26, -22, 10, 30, "beton");
  b.block(-22, 25, -9, 30, 14, "crepi2", { m: "metal", axis: "x" });
  b.block(-9, 26, 0, 30, 10, "pierre", { m: "tuile", axis: "x" });
  b.block(-48, -30, -38, -25, 10, "pierre", { m: "tuile", axis: "x" });
  b.box(-38, 0, -30, -33, 7, -26, "beton");
  b.box(-33, 0, -30, -30, 4.2, -26.6, "beton");
  b.block(-30, -30, -20, -26, 12, "crepi", { m: "tuile", axis: "x" });
  b.block(-20, -30, 0, -26, 9, "beton", { m: "metal", axis: "x" });
  // Derrière la base : un mur d'enceinte à moitié tombé
  for (let k = 0; k < 10; k++) b.box(-48, 0, -25 + k * 5, -47.4, 2.2 + ruinHash(5, k) * 2.2, -20 + k * 5, "beton");

  // La base : un barrage de sacs de sable et de blocs de béton, un autobus brûlé, des caisses
  b.sandbags(-39, -7, -38.4, -2.2);
  b.sandbags(-39, 2.2, -38.4, 7);
  b.box(-42.5, 0, 9.5, -40, 1.05, 10.1, "beton");
  b.box(-42.5, 0, -10.1, -40, 1.05, -9.5, "beton");
  car(b, -47.2, 17.6, -39.7, 19.8, "#4a5d6e");

  // Une maison basse éventrée entre la base et l'immeuble A (une ruelle de 1,6 m les sépare)
  ruin(b, -38.5, 9.5, -33.6, 15.5, {
    open: [
      { side: "n", at: -37.4, w: 1.4, kind: "door" },
      { side: "s", at: -37, w: 2.4, kind: "big" },
      { side: "e", at: 12.6, w: 1.4, kind: "door" },
      { side: "w", at: 12.2, w: 1.2, kind: "win" },
    ],
    lo: 1.6,
    hi: 3.6,
    wall: "pierre",
    seed: 31,
  });
  // Un garage sans toit au sud de la base : de quoi sortir à couvert vers la ruelle du magasin
  ruin(b, -46, -24, -40, -17.5, {
    open: [
      { side: "n", at: -44.6, w: 3, kind: "big" },
      { side: "e", at: -22.6, w: 2.4, kind: "big" },
    ],
    lo: 1.8,
    hi: 3.4,
    wall: "beton",
    seed: 43,
  });
  b.crate(-45.4, -12.6);
  b.crate(-44.2, -12.6);
  b.crate(-45.4, -12.6, 1.2, 1.2, 1.2);
  b.lamp(-40, -12, 4.5);

  // L'immeuble A, entre la rue nord et l'avenue : deux niveaux éventrés, un escalier, des fenêtres sur les deux rues
  ruin(b, -32, 9, -20, 18, {
    open: [
      { side: "s", at: -27, w: 1.4, kind: "door" },
      { side: "s", at: -23.6, w: 2.4, kind: "big" },
      { side: "s", at: -30.4, w: 1.2, kind: "win", floor: 1 },
      { side: "s", at: -25, w: 1.2, kind: "win", floor: 1 },
      { side: "n", at: -26, w: 1.4, kind: "door" },
      { side: "n", at: -30.6, w: 1.2, kind: "win" },
      { side: "n", at: -29, w: 1.2, kind: "win", floor: 1 },
      { side: "n", at: -23, w: 1.2, kind: "win", floor: 1 },
      { side: "e", at: 12.4, w: 1.4, kind: "door" },
      { side: "e", at: 14.6, w: 1.2, kind: "win", floor: 1 },
      { side: "w", at: 12, w: 1.2, kind: "win" },
    ],
    stairs: { axis: "z", start: 9.6, dir: 1, c0: -31.7, c1: -30.2 },
    lo: 3.4,
    hi: 6.9,
    wall: "crepi2",
    seed: 11,
  });

  // L'immeuble B, au bout de la rue nord, au bord de la place : un rez-de-chaussée sans toit
  ruin(b, -17, 11, -10.5, 18, {
    open: [
      { side: "n", at: -15, w: 1.4, kind: "door" },
      { side: "s", at: -15.4, w: 2.4, kind: "big" },
      { side: "e", at: 13, w: 2.4, kind: "big" },
      { side: "w", at: 15.6, w: 1.2, kind: "win" },
    ],
    lo: 2.2,
    hi: 4.4,
    wall: "crepi",
    seed: 37,
  });

  // La rue nord : des voitures brûlées, des gravats, une barricade de caisses
  car(b, -38.5, 20.2, -34.3, 22, "#7a2c22");
  rubble(b, -29.6, 22.3, 1.1, 1.3, 3);
  b.crate(-17, 22.8);
  b.crate(-15.8, 22.8);
  b.crate(-16.4, 22.8, 1.2, 1.2, 1.2);
  car(b, -12.4, 19.4, -8.2, 21.2, "#33533e");
  b.lamp(-21, 24.4, 4.6);

  // L'avenue : des voitures en travers, un trou d'obus et ses gravats, un bloc de béton
  car(b, -35, 2.4, -30.8, 4.2, "#8a7a5a");
  car(b, -28, -4.4, -23.8, -2.6, "#3c4a66");
  b.add({ k: "patch", x0: -19.5, z0: -2.2, x1: -15.3, z1: 2.2, m: "terre" });
  rubble(b, -19.6, 2.6, 0.8, 0.9, 7);
  rubble(b, -15.2, -2.8, 0.7, 0.8, 9);
  b.box(-13, 0, 3, -12.4, 1.05, 6.4, "beton");
  // Un tramway renversé en travers de l'avenue : on passe devant ou derrière
  tramWreck(b, -21.4, -1.2, -19.6, 6.4, "#9a7d2e");
  b.lamp(-24, 6.6, 4.6);

  // Le long de l'avenue, côté sud : un kiosque éventré, un abribus, un poste de sacs de sable
  ruin(b, -37, -11.5, -33.5, -8, {
    open: [
      { side: "n", at: -35.8, w: 1.4, kind: "door" },
      { side: "e", at: -10.5, w: 1.2, kind: "win" },
      { side: "w", at: -10.6, w: 1.2, kind: "win" },
    ],
    lo: 1.4,
    hi: 2.8,
    wall: "crepi2",
    seed: 41,
  });
  b.box(-27, 0, -9.2, -23, 2.4, -8.9, "decor");
  b.box(-26.6, 0, -8.9, -23.4, 0.5, -8.5, "decor");
  b.add({ k: "shelter", x0: -27, z0: -9.2, x1: -23, z1: -8.5, front: 1 });
  b.sandbags(-18.5, -10, -15.5, -9.4);

  // Le grand magasin, au sud : un hall sans toit, des brèches de tous côtés, des piliers, des comptoirs
  ruin(b, -30, -24, -12, -13, {
    open: [
      { side: "n", at: -28.4, w: 3, kind: "big" },
      { side: "n", at: -19.5, w: 3, kind: "big" },
      { side: "n", at: -14.6, w: 1.4, kind: "door" },
      { side: "s", at: -26, w: 1.4, kind: "door" },
      { side: "e", at: -21, w: 3, kind: "big" },
      { side: "w", at: -20.5, w: 3, kind: "big" },
    ],
    lo: 2.6,
    hi: 5.4,
    wall: "beton",
    seed: 23,
  });
  for (const x of [-24.5, -18])
    for (const z of [-20.2, -16.6]) b.box(x - 0.3, 0, z - 0.3, x + 0.3, 2.4 + ruinHash(x, z) * 2.6, z + 0.3, "beton");
  b.box(-27.8, 0, -17.6, -25.2, 1.05, -16.8, "bois");
  b.box(-16.8, 0, -21.2, -16, 1.05, -18.2, "bois");
  b.crate(-22, -22.6);
  b.crate(-13.4, -15.2);
  b.crate(-13.4, -15.2, 1.2, 1.2, 1.2);
  rubble(b, -21.5, -15, 0.9, 1.1, 13);

  // La ruelle à l'ouest du magasin : une voiture, des sacs de sable
  car(b, -37, -20, -35.2, -15.8, "#5c5c58");
  b.sandbags(-33.4, -15.6, -31, -15);

  // Au bord de la place, au sud : le kiosque à journaux, ses murs à hauteur d'homme
  ruin(b, -9.5, -16.5, -6, -12.5, {
    open: [
      { side: "n", at: -8.4, w: 1.4, kind: "door" },
      { side: "e", at: -15.4, w: 1.2, kind: "win" },
    ],
    lo: 1.3,
    hi: 2.6,
    wall: "pierre",
    seed: 47,
  });

  // Le bord de la place : un pan de muret, une voiture, des sacs de sable
  b.box(-9, 0, 6.5, -8.6, 1.4, 8.4, "pierre");
  b.box(-9, 0, 8.4, -8.6, 2.2, 10.2, "pierre");
  car(b, -7.6, -9.6, -3.4, -7.8, "#6e2f2a");
  b.sandbags(-4.2, 4.4, -1.6, 5);
  b.barrel(-14.5, 8.2);
  b.barrel(-31.5, -10);
  b.barrel(-6, 12);
  b.lamp(-10, -11.5, 4.6);
  b.add({ k: "patch", x0: -38, z0: -26, x1: -30, z1: -24, m: "gravier" });
  b.add({ k: "patch", x0: -46, z0: -6, x1: -40, z1: 6, m: "gravier" });
}

function ruines(): GameMap {
  const b = new Builder();
  b.box(-48, -1, -30, 48, 0, 30, "beton");
  fence(b, -48, -30, 48, 30);
  // Au milieu de la place : le bassin d'une fontaine éventrée (sa margelle s'enjambe), le drapeau du milieu au centre
  b.box(-2.6, 0, 2.2, 2.2, 0.35, 2.6, "pierre");
  b.box(-2.2, 0, -2.6, 2.6, 0.35, -2.2, "pierre");
  b.box(2.2, 0, -2.2, 2.6, 0.35, 2.6, "pierre");
  b.box(-2.6, 0, -2.6, -2.2, 0.35, 2.2, "pierre");
  b.add({ k: "patch", x0: -6, z0: -6, x1: 6, z1: 6, m: "pave" });
  const spawns: [Spawn[], Spawn[]] = [[], []];
  const ffa: Spawn[] = [];
  for (const s of [1, -1] as const) {
    b.s = s;
    ruinesSide(b);
    const team = s === 1 ? 0 : 1;
    spawns[team] = [
      b.spawn(-46, -3, 0, -3),
      b.spawn(-46, 3, 0, 3),
      b.spawn(-44, -6, 0, -6),
      b.spawn(-44, 6, 0, 6),
      b.spawn(-46, -8, 0, -8),
      b.spawn(-45, 10.5, 0, 10.5),
      b.spawn(-41, 0, 0, 0),
    ];
    ffa.push(
      b.spawn(-44, 0, 0, 0),
      b.spawn(-25, 22, 0, 22),
      b.spawn(-35, -21.5, 0, -21.5),
      b.spawn(-21.2, -18.4, 0, -18.4),
      b.spawn(-26, 13, 0, 13),
      b.spawn(-15, 0, 0, 0),
    );
    ffa.push(b.spawn(-8, 3, 0, 0));
  }
  b.s = 1;
  return {
    id: "ruines",
    ...MAP_NAMES.ruines,
    boxes: b.boxes,
    decor: b.decor,
    bounds: { x0: -48, z0: -30, x1: 48, z1: 30 },
    spawns,
    ffa,
    flags: [
      { x: -44, y: 0, z: 0 },
      { x: 44, y: 0, z: 0 },
    ],
    zone: { x: 0, z: 0, r: 6 },
    depots: [
      { x: 21, y: 0, z: 18.5 },
      { x: 28, y: 0, z: -7.4 },
    ],
    points: [
      { x: -25, y: 0, z: 21.5 },
      { x: 0, y: 0, z: 0 },
      { x: 25, y: 0, z: -21.5 },
    ],
    light: "aube",
  };
}

// ---------------------------------------------------------------------------
// Le Village du désert
// ---------------------------------------------------------------------------

/**
 * Une maison du désert, à toit-terrasse : ses murs (portes, fenêtres) montent 90 cm au-dessus du toit pour faire un
 * parapet. Avec `floors: 2`, un étage et son escalier intérieur. `climb` : un escalier extérieur le long d'un mur, qui
 * monte sur la terrasse par une brèche du parapet.
 */
function flatHouse(
  b: Builder,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  o: {
    open: Opening[];
    wall: Mat;
    floors?: 1 | 2;
    stairs?: { axis: "x" | "z"; start: number; dir: 1 | -1; c0: number; c1: number };
    climb?: { side: Side; axis: "x" | "z"; start: number; dir: 1 | -1; c0: number; c1: number; gap: [number, number] };
  },
) {
  const floors = o.floors ?? 1;
  const roof = floors === 2 ? STORY * 2 + SLAB : STORY + SLAB;
  const top = roof + 0.9;
  const holesFor = (side: Side) => {
    const out = o.open
      .filter((p) => p.side === side)
      .map((p) => {
        const base = (p.floor ?? 0) === 1 ? STORY + SLAB : 0;
        const [lo, hi] = p.kind === "door" ? [0, 2.3] : p.kind === "big" ? [0, 2.9] : [1.05, 2.1];
        return { a: p.at, b: p.at + p.w, y0: base + lo, y1: base + hi };
      });
    if (o.climb && o.climb.side === side) out.push({ a: o.climb.gap[0], b: o.climb.gap[1], y0: roof, y1: top + 0.1 });
    return out;
  };
  b.wall("x", x0, x1, z0 + WALL / 2, WALL, 0, top, holesFor("s"), o.wall);
  b.wall("x", x0, x1, z1 - WALL / 2, WALL, 0, top, holesFor("n"), o.wall);
  b.wall("z", z0 + WALL, z1 - WALL, x0 + WALL / 2, WALL, 0, top, holesFor("w"), o.wall);
  b.wall("z", z0 + WALL, z1 - WALL, x1 - WALL / 2, WALL, 0, top, holesFor("e"), o.wall);
  if (floors === 2 && o.stairs) {
    const st = o.stairs;
    const r = b.stairs(st.axis, st.start, st.dir, st.c0, st.c1, 0, STORY + SLAB, "planche");
    const pad = 0.4;
    const hole: [number, number, number, number] =
      st.axis === "z"
        ? [r[0], st.dir === 1 ? r[1] - pad : r[1], r[2], st.dir === 1 ? r[3] : r[3] + pad]
        : [st.dir === 1 ? r[0] - pad : r[0], r[1], st.dir === 1 ? r[2] : r[2] + pad, r[3]];
    b.slab(x0 + WALL, z0 + WALL, x1 - WALL, z1 - WALL, STORY, STORY + SLAB, hole, "planche");
  }
  // Le toit-terrasse
  b.box(x0 + WALL, roof - SLAB, z0 + WALL, x1 - WALL, roof, z1 - WALL, o.wall);
  if (o.climb) {
    const c = o.climb;
    b.stairs(c.axis, c.start, c.dir, c.c0, c.c1, 0, roof, o.wall);
  }
  const where: Record<Side, { axis: "x" | "z"; c: number; out: 1 | -1 }> = {
    s: { axis: "x", c: z0 + WALL / 2, out: -1 },
    n: { axis: "x", c: z1 - WALL / 2, out: 1 },
    w: { axis: "z", c: x0 + WALL / 2, out: -1 },
    e: { axis: "z", c: x1 - WALL / 2, out: 1 },
  };
  const open: Hole[] = (["n", "s", "e", "w"] as Side[]).flatMap((side) =>
    o.open
      .filter((q) => q.side === side)
      .map((p) => {
        const h = holesFor(side).find((x) => x.a === p.at)!;
        return { ...where[side], a0: h.a, a1: h.b, y0: h.y0, y1: h.y1, kind: p.kind };
      }),
  );
  b.add({ k: "house", x0, z0, x1, z1, top, wall: o.wall, open });
}

/** Une maison du bord, où l'on n'entre pas : un cube d'enduit à toit plat, ses fenêtres closes */
function blindHouse(b: Builder, x0: number, z0: number, x1: number, z1: number, h: number, m: Mat) {
  b.box(x0, 0, z0, x1, h, z1, m);
  b.add({ k: "house", x0, z0, x1, z1, top: h, wall: m, open: [], blind: true });
}

/** Un palmier : son stipe arrête les balles, ses palmes ne sont que du décor */
function palmTree(b: Builder, x: number, z: number, h = 7) {
  b.box(x - 0.2, 0, z - 0.2, x + 0.2, h * 0.75, z + 0.2, "bois");
  b.add({ k: "palm", x, z, h });
}

function desertSide(b: Builder) {
  // Les maisons du bord, au nord et au sud
  blindHouse(b, -48, 26, -38, 30, 5.5, "ocre");
  blindHouse(b, -38, 25.4, -30, 30, 7.2, "ocre");
  blindHouse(b, -30, 26, -22, 30, 5, "crepi");
  blindHouse(b, -22, 25.6, -12, 30, 6.6, "ocre");
  blindHouse(b, -12, 26, 0, 30, 5.8, "ocre");
  blindHouse(b, -48, -30, -36, -26, 6, "ocre");
  blindHouse(b, -36, -30, -28, -25.6, 4.8, "crepi");
  blindHouse(b, -28, -30, -18, -26, 6.8, "ocre");
  blindHouse(b, -18, -30, -8, -26, 5.2, "ocre");
  blindHouse(b, -8, -30, 0, -25.6, 6, "crepi");

  // La kasbah, la base : ses hauts murs, deux portes vers le village, un mur entre elles pour s'abriter
  b.box(-48, 0, 12, -38, 3.6, 12.6, "ocre");
  b.box(-48, 0, -12.6, -38, 3.6, -12, "ocre");
  b.box(-48, 0, -12, -47.4, 3.6, 12, "ocre");
  b.box(-38.6, 0, -12, -38, 3.2, -7, "ocre");
  b.box(-38.6, 0, -3, -38, 3.2, 3, "ocre");
  b.box(-38.6, 0, 7, -38, 3.2, 12, "ocre");
  b.crate(-46.4, -10.8);
  b.crate(-45.2, -10.8);
  b.crate(-46.4, -10.8, 1.2, 1.2, 1.2);
  palmTree(b, -45, 9.6, 6.5);

  // Le souk, au nord : une rue couverte de toiles rayées, des étals de chaque côté
  const colors = ["#b33a2a", "#2c5a8a", "#c9902c", "#3f6b3a"];
  for (let k = 0; k < 7; k++) {
    const xa = -38 + k * 4;
    b.add({ k: "awning", x0: xa, z0: 18, x1: xa + 4, z1: 24.8, y: 3.25, color: colors[k % 4]! });
    for (const z of [18.1, 24.7]) b.box(xa - 0.07, 0, z - 0.07, xa + 0.07, 3.2, z + 0.07, "bois");
  }
  for (const z of [18.1, 24.7]) b.box(-10.07, 0, z - 0.07, -9.93, 3.2, z + 0.07, "bois");
  for (const x of [-35, -26.5, -18]) b.box(x, 0, 23.3, x + 1.8, 0.9, 24.1, "bois");
  for (const x of [-31, -22.5]) b.box(x, 0, 18.2, x + 1.8, 0.9, 19, "bois");
  b.crate(-14.2, 23.8);
  b.crate(-27.6, 19.3, 0.8, 0.8);

  // Deux maisons entre le souk et la grand-rue, à toit-terrasse, un escalier dehors pour y monter
  flatHouse(b, -36, 9, -28, 16.5, {
    open: [
      { side: "n", at: -33, w: 1.4, kind: "door" },
      { side: "s", at: -31, w: 1.4, kind: "door" },
      { side: "e", at: 11.5, w: 1.4, kind: "door" },
      { side: "s", at: -34.6, w: 1.1, kind: "win" },
      { side: "n", at: -30.2, w: 1.1, kind: "win" },
    ],
    wall: "ocre",
    climb: { side: "w", axis: "z", start: 10, dir: 1, c0: -37.5, c1: -36.1, gap: [12.6, 14.2] },
  });
  flatHouse(b, -24, 10, -16, 16.5, {
    open: [
      { side: "n", at: -21, w: 1.4, kind: "door" },
      { side: "s", at: -19.4, w: 1.4, kind: "door" },
      { side: "w", at: 12.4, w: 1.4, kind: "door" },
      { side: "s", at: -22.8, w: 1.1, kind: "win" },
      { side: "n", at: -18, w: 1.1, kind: "win" },
    ],
    wall: "ocre",
    climb: { side: "e", axis: "z", start: 10.4, dir: 1, c0: -15.9, c1: -14.5, gap: [13, 14.6] },
  });

  // La grand-rue : une charrette, des caisses, des jarres (des bidons qu'on évite), un muret, des palmiers
  farmCart(b, -33.2, 1, -31, 2.3, -1, 1.1);
  b.crate(-26.4, -3.2);
  b.crate(-25.2, -3.2, 1.2, 0.9);
  b.box(-22.4, 0, 0.4, -22, 1.1, 3.2, "ocre");
  palmTree(b, -34, 7.4, 7);
  palmTree(b, -21, -7.4, 6.6);
  b.barrel(-29.4, 4.6);
  b.barrel(-12.6, 1.6);

  // La tour de guet, au bord de la place : un étage, des fenêtres de tous côtés
  flatHouse(b, -16, -11.5, -11, -6, {
    floors: 2,
    open: [
      { side: "n", at: -14.2, w: 1.4, kind: "door" },
      { side: "w", at: -9.6, w: 1.4, kind: "door" },
      { side: "e", at: -9.4, w: 1, kind: "win", floor: 1 },
      { side: "n", at: -13.9, w: 1, kind: "win", floor: 1 },
      { side: "w", at: -9.2, w: 1, kind: "win", floor: 1 },
      { side: "s", at: -14, w: 1, kind: "win", floor: 1 },
    ],
    stairs: { axis: "x", start: -15.6, dir: 1, c0: -11.2, c1: -9.9 },
    wall: "ocre",
  });

  // La palmeraie, au sud : des murets de terre entre les jardins, une rigole, des palmiers, une cabane
  b.box(-36.2, 0, -22, -35.8, 1.1, -15, "ocre");
  b.box(-30, 0, -16.2, -24, 1.1, -15.8, "ocre");
  b.box(-22.2, 0, -24, -21.8, 1.1, -18, "ocre");
  b.box(-16, 0, -21.2, -10, 1.1, -20.8, "ocre");
  b.box(-8.2, 0, -18, -7.8, 1.1, -13, "ocre");
  b.add({ k: "water", x0: -38, z0: -19.3, x1: -10, z1: -18.7, y: 0.05 });
  for (const [x, z, h] of [
    [-38, -24, 7.2],
    [-33, -19, 6.4],
    [-26.6, -23.4, 7.6],
    [-25.6, -13.6, 6.8],
    [-18.6, -16.6, 7],
    [-13, -24, 6.6],
    [-9.4, -15.4, 7.4],
  ] as const)
    palmTree(b, x, z, h);
  flatHouse(b, -32, -25.6, -27.6, -21.4, {
    open: [
      { side: "n", at: -30.8, w: 1.4, kind: "door" },
      { side: "e", at: -24.4, w: 1.1, kind: "win" },
    ],
    wall: "crepi",
    climb: { side: "w", axis: "z", start: -21.6, dir: -1, c0: -33.5, c1: -32.1, gap: [-24.8, -23.2] },
  });
  b.add({ k: "patch", x0: -38, z0: -25, x1: -10, z1: -13, m: "terre" });

  // Le bord de la place : une arcade (des piliers et leur linteau), des palmiers autour du bassin
  for (let x = -9; x <= -3; x += 2) b.box(x - 0.3, 0, 8.4, x + 0.3, 2.8, 9, "ocre");
  b.box(-9.3, 2.8, 8.4, -2.7, 3.3, 9, "ocre");
  palmTree(b, -4.6, 4.6, 7.6);
  palmTree(b, -4.6, -4.6, 6.8);
}

function desert(): GameMap {
  const b = new Builder();
  b.box(-48, -1, -30, 48, 0, 30, "sable");
  fence(b, -48, -30, 48, 30);
  // Au milieu : le bassin de l'oasis, sa margelle qu'on enjambe, l'eau
  b.box(-2.6, 0, 2.2, 2.2, 0.35, 2.6, "ocre");
  b.box(-2.2, 0, -2.6, 2.6, 0.35, -2.2, "ocre");
  b.box(2.2, 0, -2.2, 2.6, 0.35, 2.6, "ocre");
  b.box(-2.6, 0, -2.6, -2.2, 0.35, 2.2, "ocre");
  b.add({ k: "water", x0: -2.2, z0: -2.2, x1: 2.2, z1: 2.2, y: 0.18 });
  b.add({ k: "patch", x0: -7, z0: -7, x1: 7, z1: 7, m: "pave" });
  const spawns: [Spawn[], Spawn[]] = [[], []];
  const ffa: Spawn[] = [];
  for (const s of [1, -1] as const) {
    b.s = s;
    desertSide(b);
    const team = s === 1 ? 0 : 1;
    spawns[team] = [
      b.spawn(-46, -3, 0, -3),
      b.spawn(-46, 3, 0, 3),
      b.spawn(-44, -6, 0, -6),
      b.spawn(-44, 6, 0, 6),
      b.spawn(-43, -9, 0, -9),
      b.spawn(-42, 9, 0, 9),
      b.spawn(-41, 0, 0, 0),
    ];
    ffa.push(
      b.spawn(-44, 0, 0, 0),
      b.spawn(-30, 21.4, 0, 21.4),
      b.spawn(-26, -19, 0, -19),
      b.spawn(-30, -1, 0, 0),
      b.spawn(-20, 13, 0, 13),
      b.spawn(-13.5, -8.5, 0, 0),
    );
    ffa.push(b.spawn(-7, 6, 0, 0));
  }
  b.s = 1;
  return {
    id: "desert",
    ...MAP_NAMES.desert,
    boxes: b.boxes,
    decor: b.decor,
    bounds: { x0: -48, z0: -30, x1: 48, z1: 30 },
    spawns,
    ffa,
    flags: [
      { x: -44, y: 0, z: 0 },
      { x: 44, y: 0, z: 0 },
    ],
    zone: { x: 0, z: 0, r: 6 },
    depots: [
      { x: 24, y: 0, z: 18.5 },
      { x: 22, y: 0, z: -4 },
    ],
    points: [
      { x: -27, y: 0, z: 21.4 },
      { x: 0, y: 0, z: 0 },
      { x: 27, y: 0, z: -21.4 },
    ],
    light: "midi",
  };
}

// ---------------------------------------------------------------------------
// L'Usine
// ---------------------------------------------------------------------------

function usineSide(b: Builder) {
  // Les bâtiments du bord, en brique et en béton, aux toits de tôle
  b.block(-48, 26, -34, 30, 8, "brique", { m: "metal", axis: "x" });
  b.block(-34, 25.5, -20, 30, 10, "brique", { m: "metal", axis: "x" });
  b.block(-20, 26, -8, 30, 7, "beton", { m: "metal", axis: "x" });
  b.block(-8, 26, 0, 30, 9, "brique", { m: "metal", axis: "x" });
  b.block(-48, -30, -36, -26, 7, "beton", { m: "metal", axis: "x" });
  b.block(-36, -30, -24, -25.5, 9, "brique", { m: "metal", axis: "x" });
  b.block(-24, -30, -12, -26, 8, "brique", { m: "metal", axis: "x" });
  b.block(-12, -30, 0, -26, 6.5, "beton", { m: "metal", axis: "x" });

  // La base : l'enceinte de brique, trois passages vers la cour, la loge du gardien
  b.box(-48, 0, 12, -38, 2.2, 12.5, "brique");
  b.box(-48, 0, -12.5, -38, 2.2, -12, "brique");
  b.box(-48, 0, -12, -47.5, 2.2, 12, "brique");
  b.box(-38.5, 0, -12, -38, 2.2, -7.2, "brique");
  b.box(-38.5, 0, -2.6, -38, 2.2, 2.6, "brique");
  b.box(-38.5, 0, 7.2, -38, 2.2, 12, "brique");
  flatHouse(b, -46.6, 8, -43, 11.4, {
    open: [
      { side: "e", at: 9, w: 1.4, kind: "door" },
      { side: "s", at: -45.4, w: 1.2, kind: "win" },
    ],
    wall: "brique",
  });
  b.crate(-46.4, -10.8);
  b.crate(-45.2, -10.8);

  // La halle des machines, au milieu (ce côté-ci : son mur ouest et la moitié des deux autres) : une grande porte, des
  // portes de côté, des fenêtres hautes ; dedans, une passerelle tout autour à 3,5 m et des machines
  b.wall(
    "z",
    -8,
    8,
    -11.85,
    0.3,
    0,
    8,
    [
      { a: -2.2, b: 2.2, y0: 0, y1: 4.2 },
      { a: -6.2, b: -4.6, y0: 5, y1: 6.6 },
      { a: 4.6, b: 6.2, y0: 5, y1: 6.6 },
    ],
    "brique",
  );
  b.wall(
    "x",
    -12,
    0,
    7.85,
    0.3,
    0,
    8,
    [
      { a: -7.2, b: -5.2, y0: 0, y1: 3 },
      { a: -10.4, b: -8.8, y0: 5, y1: 6.6 },
      { a: -4, b: -2.4, y0: 5, y1: 6.6 },
    ],
    "brique",
  );
  b.wall(
    "x",
    -12,
    0,
    -7.85,
    0.3,
    0,
    8,
    [
      { a: -7.2, b: -5.2, y0: 0, y1: 3 },
      { a: -10.4, b: -8.8, y0: 5, y1: 6.6 },
      { a: -4, b: -2.4, y0: 5, y1: 6.6 },
    ],
    "brique",
  );
  // Les passerelles, et l'escalier qui y monte le long du mur ouest
  b.box(-11.7, 3.3, 6.4, 0, 3.5, 7.7, "metal");
  b.box(-11.7, 3.3, -7.7, 0, 3.5, -6.4, "metal");
  // Leurs garde-corps : une main courante, une lisse, des montants (on voit et on tire au travers)
  for (const z of [6.4, -6.4]) {
    b.box(-10.3, 4.42, z - 0.03, 0, 4.5, z + 0.03, "metal");
    b.box(-10.3, 3.95, z - 0.02, 0, 4.0, z + 0.02, "metal");
    for (let x = -10.3; x < 0; x += 2) b.box(x, 3.5, z - 0.03, x + 0.06, 4.42, z + 0.03, "metal");
  }
  b.stairs("z", 2.56, 1, -11.7, -10.4, 0, 3.5, "metal");
  b.stairs("z", -2.56, -1, -11.7, -10.4, 0, 3.5, "metal");
  // Les machines : une presse, un tour, un bâti couché
  b.box(-9, 0, -4.2, -6, 2.4, -1.6, "metal");
  b.box(-4.2, 0, 2.2, -1.6, 1.6, 4.6, "rouille");
  b.box(-5.4, 0, -5.8, -3.6, 3.2, -4.2, "metal");
  b.crate(-8.6, 4.6);

  // Le parc, au nord : deux citernes couchées, une rampe de tuyaux au-dessus, des palettes, un chariot élévateur
  b.box(-36, 0, 18.6, -28.4, 3, 21.4, "decor");
  b.add({ k: "tank", x0: -36, x1: -28.4, z: 20, y: 1.35, r: 1.5 });
  b.box(-25, 0, 21.7, -19, 2.4, 23.9, "decor");
  b.add({ k: "tank", x0: -25, x1: -19, z: 22.8, y: 1, r: 1.2 });
  // Les berceaux des citernes
  for (const x of [-35, -29.4]) b.box(x - 0.2, 0, 18.7, x + 0.2, 0.6, 21.3, "beton");
  for (const x of [-24, -20]) b.box(x - 0.2, 0, 21.8, x + 0.2, 0.5, 23.8, "beton");
  b.add({ k: "tank", x0: -38, x1: -12, z: 15, y: 3.4, r: 0.32 });
  b.add({ k: "tank", x0: -38, x1: -12, z: 15.9, y: 3.4, r: 0.22 });
  // La rampe des tuyaux : des portiques de deux poteaux et leur traverse
  for (const x of [-37, -30, -23, -16]) {
    for (const z of [14.6, 16.2]) b.box(x - 0.12, 0, z - 0.12, x + 0.12, 3.6, z + 0.12, "metal");
    b.box(x - 0.12, 3.45, 14.5, x + 0.12, 3.6, 16.3, "metal");
  }
  b.crate(-25.4, 17.6);
  b.crate(-24.2, 17.6);
  b.crate(-24.8, 17.6, 1.2, 1.2, 1.2);
  forkliftAt(b, -17.6, 19.4, -15.2, 20.8, "#c9a227");
  b.barrel(-32, 23.6);

  // La cour, entre la base et la halle : un chariot élévateur, des caisses, un bloc de béton, des fûts
  forkliftAt(b, -31.2, -5.8, -28.8, -4.4, "#c9a227");
  b.crate(-24, 3);
  b.crate(-24, 4.2);
  b.crate(-24, 3.6, 1.2, 1.2, 1.2);
  b.box(-34.4, 0, 5.4, -30.8, 1.05, 6, "beton");
  b.barrel(-21, -6.4);
  b.barrel(-34, 9.4);

  // Le quai de chargement, au sud : une plate-forme surélevée (des marches à chaque bout), des remorques garées
  b.box(-36.2, 0, -25.5, -14.2, 1.2, -21.6, "beton");
  b.stairs("x", -37.5, 1, -24.5, -22.6, 0, 1.2, "beton");
  b.stairs("x", -12.9, -1, -24.5, -22.6, 0, 1.2, "beton");
  car(b, -34, -21.2, -26, -18.9, "#7b8a92");
  car(b, -22, -21.2, -14.6, -18.9, "#8a3a2c");
  // Les bureaux : deux niveaux, des fenêtres sur la cour et sur le quai
  flatHouse(b, -34.4, -16.4, -26, -11, {
    floors: 2,
    open: [
      { side: "n", at: -31, w: 1.4, kind: "door" },
      { side: "e", at: -14.4, w: 1.4, kind: "door" },
      { side: "n", at: -33.6, w: 1.2, kind: "win" },
      { side: "n", at: -28.6, w: 1.2, kind: "win", floor: 1 },
      { side: "n", at: -32.8, w: 1.2, kind: "win", floor: 1 },
      { side: "s", at: -30.4, w: 1.2, kind: "win", floor: 1 },
      { side: "e", at: -12.8, w: 1.2, kind: "win", floor: 1 },
    ],
    stairs: { axis: "x", start: -34, dir: 1, c0: -16.1, c1: -14.8 },
    wall: "brique",
  });
  // La cheminée : un pied de brique, et sa colonne qui fume
  b.box(-21.2, 0, -15.2, -18.8, 4, -12.8, "brique");
  b.add({ k: "chimney", x: -20, z: -14, r: 1, h: 26 });
  b.lamp(-24, -9, 5);
  b.add({ k: "patch", x0: -38, z0: -18, x1: -12, z1: -10, m: "gravier" });
  b.add({ k: "patch", x0: -38, z0: 13, x1: -12, z1: 25, m: "gravier" });
}

function usine(): GameMap {
  const b = new Builder();
  b.box(-48, -1, -30, 48, 0, 30, "beton");
  fence(b, -48, -30, 48, 30);
  // Le toit de la halle : deux pans de tôle, et entre eux une verrière brisée qui laisse entrer le jour ; ses poutres
  b.box(-12.2, 8, -8.2, 12.2, 8.25, -1.6, "metal");
  b.box(-12.2, 8, 1.6, 12.2, 8.25, 8.2, "metal");
  for (let x = -10; x <= 10; x += 4) b.box(x - 0.12, 7.75, -1.6, x + 0.12, 8, 1.6, "metal");
  const spawns: [Spawn[], Spawn[]] = [[], []];
  const ffa: Spawn[] = [];
  for (const s of [1, -1] as const) {
    b.s = s;
    usineSide(b);
    const team = s === 1 ? 0 : 1;
    spawns[team] = [
      b.spawn(-46, -3, 0, -3),
      b.spawn(-46, 3, 0, 3),
      b.spawn(-44, -6, 0, -6),
      b.spawn(-44, 6, 0, 6),
      b.spawn(-43, -9, 0, -9),
      b.spawn(-41, 4.5, 0, 4.5),
      b.spawn(-41, 0, 0, 0),
    ];
    ffa.push(
      b.spawn(-44, 0, 0, 0),
      b.spawn(-27, 17, 0, 17),
      b.spawn(-28, -14, 0, -14),
      b.spawn(-28, 0, 0, 0),
      b.spawn(-9, 1.6, 0, 0),
      b.spawn(-18, -23.5, 0, -23.5, 1.2),
    );
    ffa.push(b.spawn(-15, 10.5, 0, 10.5));
  }
  b.s = 1;
  return {
    id: "usine",
    ...MAP_NAMES.usine,
    boxes: b.boxes,
    decor: b.decor,
    bounds: { x0: -48, z0: -30, x1: 48, z1: 30 },
    spawns,
    ffa,
    flags: [
      { x: -44, y: 0, z: 0 },
      { x: 44, y: 0, z: 0 },
    ],
    zone: { x: 0, z: 0, r: 6 },
    depots: [
      { x: 23, y: 0, z: 17 },
      { x: 28, y: 0, z: -3 },
    ],
    points: [
      { x: -26, y: 0, z: 18.8 },
      { x: 0, y: 0, z: 0 },
      { x: 26, y: 0, z: -18.8 },
    ],
    light: "soir",
  };
}

// ---------------------------------------------------------------------------
// L'Aérodrome
// ---------------------------------------------------------------------------

/**
 * Un hangar voûté qu'on traverse de part en part, le long de x : une voûte de tôle de x0 à x1, large de z0 à z1, haute
 * de h. Ce qui arrête les pas et les balles suit la voûte de près (le bas des parois, ses épaules, le haut).
 */
function hangar(b: Builder, x0: number, z0: number, x1: number, z1: number, h: number) {
  const w = (z1 - z0) / 2;
  b.box(x0, 0, z0, x1, h * 0.5, z0 + 0.4, "decor");
  b.box(x0, 0, z1 - 0.4, x1, h * 0.5, z1, "decor");
  b.box(x0, h * 0.5, z0, x1, h * 0.8, z0 + w * 0.4, "decor");
  b.box(x0, h * 0.5, z1 - w * 0.4, x1, h * 0.8, z1, "decor");
  b.box(x0, h * 0.8, z0 + w * 0.4, x1, h, z1 - w * 0.4, "decor");
  b.add({ k: "hangar", x0, z0, x1, z1, h });
}

/**
 * Un avion garé, le nez vers `dir` (±x ou ±z) : son fuselage et ses ailes arrêtent les pas et les balles (sous les
 * ailes, on ne passe pas debout), sa dérive aussi
 */
function plane(b: Builder, x: number, z: number, dir: "+x" | "-x" | "+z" | "-z", color: string, L = 8.6, span = 10) {
  const alongX = dir === "+x" || dir === "-x";
  const s = dir === "+x" || dir === "+z" ? 1 : -1;
  const at = (a: number, c: number) => (alongX ? [x + a, z + c] : [x + c, z + a]) as [number, number];
  const box = (a0: number, a1: number, y0: number, y1: number, c0: number, c1: number) => {
    const [px0, pz0] = at(a0, c0);
    const [px1, pz1] = at(a1, c1);
    b.box(Math.min(px0, px1), y0, Math.min(pz0, pz1), Math.max(px0, px1), y1, Math.max(pz0, pz1), "decor");
  };
  box(-L / 2, L / 2, 0.55, 2.2, -0.85, 0.85);
  box(s * 0.6 - 1.1, s * 0.6 + 1.1, 1.05, 1.35, -span / 2, span / 2);
  box(-s * L * 0.5, -s * (L * 0.5 - 1.1), 2.2, 3.5, -0.1, 0.1);
  b.add({ k: "plane", x, z, dir, color, L, span });
}

function aerodromeSide(b: Builder) {
  // La base : un rempart de sacs de sable, trois passages, une jeep, des caisses, la manche à air
  b.box(-39.2, 0, -12, -38.6, 1.9, -7.2, "sacs");
  b.box(-39.2, 0, -2.6, -38.6, 1.9, 2.6, "sacs");
  b.box(-39.2, 0, 7.2, -38.6, 1.9, 12, "sacs");
  b.box(-48, 0, 11.4, -39.2, 1.9, 12, "sacs");
  b.box(-48, 0, -12, -39.2, 1.9, -11.4, "sacs");
  b.box(-48, 0, -11.4, -47.6, 1.9, 11.4, "sacs");
  car(b, -46.4, 7.6, -43.6, 9.2, "#4b5a3a");
  b.crate(-46.4, -9.8);
  b.crate(-45.2, -9.8);
  b.windsock(-44, -6.4);
  b.lamp(-40, 11, 5);

  // Au nord : le hangar, qu'on traverse autour d'un avion ; l'atelier et son camion-citerne
  hangar(b, -36, 14, -24, 28, 7.5);
  plane(b, -30, 21, "+x", "#6f7f5c");
  car(b, -21.6, 15.2, -15.4, 17.4, "#8a8a2c");
  flatHouse(b, -20, 20, -13.6, 26, {
    open: [
      { side: "s", at: -17.8, w: 1.4, kind: "door" },
      { side: "w", at: 22.6, w: 1.1, kind: "win" },
      { side: "e", at: 23.2, w: 1.4, kind: "door" },
    ],
    wall: "crepi2",
    climb: { side: "n", axis: "x", start: -19.6, dir: 1, c0: 26.1, c1: 27.5, gap: [-16.4, -14.8] },
  });
  b.crate(-22.6, 22.6);
  b.crate(-22.6, 23.8);
  b.barrel(-11.2, 18.4);
  b.barrel(-22.4, 27);

  // L'aire de stationnement, au milieu : la tour de contrôle (un étage vitré), des chariots à bagages, un mur
  // pare-souffle, un camion-citerne
  flatHouse(b, -9.5, 6, -4, 11.5, {
    floors: 2,
    open: [
      { side: "e", at: 9, w: 1.4, kind: "door" },
      { side: "w", at: 9, w: 1.2, kind: "win" },
      { side: "n", at: -8.2, w: 1.6, kind: "win", floor: 1 },
      { side: "s", at: -8.4, w: 1.6, kind: "win", floor: 1 },
      { side: "e", at: 7, w: 1.4, kind: "win", floor: 1 },
      { side: "w", at: 8.4, w: 1.6, kind: "win", floor: 1 },
    ],
    stairs: { axis: "x", start: -9.1, dir: 1, c0: 6.3, c1: 7.6 },
    wall: "crepi2",
  });
  car(b, -31.4, -1.2, -25.4, 1, "#9a3a2c");
  for (const [x, z] of [
    [-22, 4.6],
    [-20, 4.6],
    [-18, 4.6],
  ] as const) {
    b.box(x - 0.8, 0, z - 0.45, x + 0.8, 1, z + 0.45, "decor");
    b.add({ k: "baggage", x0: x - 0.8, z0: z - 0.45, x1: x + 0.8, z1: z + 0.45 });
  }
  b.box(-14.4, 0, -5.4, -14, 2, -2, "decor");
  b.add({ k: "twall", x0: -14.4, z0: -5.4, x1: -14, z1: -2, h: 2 });
  b.box(-34.4, 0, -10, -30.8, 1.05, -9.4, "beton");
  b.barrel(-12.6, 3.2);

  // Au sud : deux avions dans leurs alvéoles de sacs de sable, ouvertes vers le nord ; la ligne jaune du roulage
  for (const x0 of [-38, -24]) {
    b.box(x0, 0, -26.4, x0 + 10, 1.6, -25.8, "sacs");
    b.box(x0, 0, -25.8, x0 + 0.6, 1.6, -18.6, "sacs");
    b.box(x0 + 9.4, 0, -25.8, x0 + 10, 1.6, -18.6, "sacs");
    plane(b, x0 + 5, -21.8, "+z", x0 === -38 ? "#5c6e7e" : "#7e6a4c", 7.4, 8);
  }
  b.add({ k: "marks", x0: -42, x1: -6, z: -15, color: "#d9b52e" });
  b.crate(-12.4, -22.6);
  b.crate(-12.4, -21.4);
  b.windsock(-10, -27);
  b.add({ k: "patch", x0: -48, z0: -30, x1: -40, z1: -13, m: "herbe" });
  b.add({ k: "patch", x0: -12, z0: 12, x1: -1, z1: 28, m: "herbe" });
}

function aerodrome(): GameMap {
  const b = new Builder();
  b.box(-48, -1, -30, 48, 0, 30, "beton");
  fence(b, -48, -30, 48, 30);
  // La ligne blanche au milieu de l'aire
  b.add({ k: "marks", x0: -40, x1: 40, z: 0, color: "#e6e2d6" });
  const spawns: [Spawn[], Spawn[]] = [[], []];
  const ffa: Spawn[] = [];
  for (const s of [1, -1] as const) {
    b.s = s;
    aerodromeSide(b);
    const team = s === 1 ? 0 : 1;
    spawns[team] = [
      b.spawn(-46, -3, 0, -3),
      b.spawn(-46, 3, 0, 3),
      b.spawn(-44, -6, 0, -6),
      b.spawn(-43, 5, 0, 5),
      b.spawn(-46, -6.5, 0, -6.5),
      b.spawn(-41, -9, 0, -9),
      b.spawn(-41, 0, 0, 0),
    ];
    ffa.push(
      b.spawn(-44, 0, 0, 0),
      b.spawn(-30, 15.2, 0, 15.2),
      b.spawn(-19, -16, 0, -16),
      b.spawn(-28, -4, 0, 0),
      b.spawn(-6, 16, 0, 16),
      b.spawn(-5.6, 10.4, 0, 0),
    );
    ffa.push(b.spawn(-4, -5, 0, 0));
  }
  b.s = 1;
  return {
    id: "aerodrome",
    ...MAP_NAMES.aerodrome,
    boxes: b.boxes,
    decor: b.decor,
    bounds: { x0: -48, z0: -30, x1: 48, z1: 30 },
    spawns,
    ffa,
    flags: [
      { x: -44, y: 0, z: 0 },
      { x: 44, y: 0, z: 0 },
    ],
    zone: { x: 0, z: 0, r: 6 },
    depots: [
      { x: 26, y: 0, z: -19 },
      { x: 24, y: 0, z: 4 },
    ],
    points: [
      { x: -18, y: 0, z: 18.8 },
      { x: 0, y: 0, z: 0 },
      { x: 18, y: 0, z: -18.8 },
    ],
    light: "gris",
  };
}

// ---------------------------------------------------------------------------
// La Carrière
// ---------------------------------------------------------------------------

/** Un éboulis : des blocs de roche entassés, de plus en plus petits vers le haut (dessinés en vraies roches) */
function boulders(b: Builder, x: number, z: number, r: number, h: number, seed: number, y = 0) {
  for (let k = 0; k < 3; k++) {
    const rr = r * (1 - k * 0.28);
    const dx = (ruinHash(seed, k) - 0.5) * r * 0.5;
    const dz = (ruinHash(seed + 3, k) - 0.5) * r * 0.5;
    b.box(x + dx - rr, y + h * k * 0.34, z + dz - rr * 0.85, x + dx + rr, y + h * (k + 1) * 0.34, z + dz + rr * 0.85, "roche");
  }
}

/**
 * Un escalier taillé en pente douce (marches de 20 cm au plus) : il monte de y0 à y1 le long de `axis` et finit à `end`,
 * en montant dans le sens `dir`, entre c0 et c1 sur l'autre axe
 */
function gentleStairs(b: Builder, axis: "x" | "z", end: number, dir: 1 | -1, c0: number, c1: number, y0: number, y1: number, m: Mat) {
  const n = Math.ceil((y1 - y0) / 0.2 - 1e-6);
  const rise = (y1 - y0) / n;
  const run = 0.32;
  for (let i = 0; i < n; i++) {
    const from = end - dir * (n - i) * run;
    const lo = Math.min(from, end);
    const hi = Math.max(from, end);
    if (axis === "z") b.box(c0, y0, lo, c1, y0 + (i + 1) * rise, hi, m);
    else b.box(lo, y0, c0, hi, y0 + (i + 1) * rise, c1, m);
  }
}

/**
 * Un tapis roulant en pente : son bas, à hauteur d'homme, arrête les pas (des tronçons trop hauts l'un sur l'autre pour
 * qu'on y monte comme un escalier) ; plus haut, on passe dessous, entre ses pieds, qui arrêtent les pas eux aussi
 */
function conveyorAt(b: Builder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  const flat = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.ceil(flat / 0.7));
  for (let k = 0; k < n; k++) {
    const t0 = k / n;
    const t1 = (k + 1) / n;
    if (y0 + (y1 - y0) * t0 > 1.9) break;
    const ax = x0 + (x1 - x0) * t0;
    const az = z0 + (z1 - z0) * t0;
    const bx = x0 + (x1 - x0) * t1;
    const bz = z0 + (z1 - z0) * t1;
    const top = y0 + (y1 - y0) * t1 + 0.05;
    b.box(Math.min(ax, bx) - 0.3, 0, Math.min(az, bz) - 0.3, Math.max(ax, bx) + 0.3, top, Math.max(az, bz) + 0.3, "decor");
  }
  // Les deux pieds d'un support, d'un seul bloc : trop proches pour qu'on passe entre eux, ils laissaient entre eux un
  // recoin où un bot s'enfonçait sans pouvoir en ressortir
  const legs = conveyorLegs(x0, y0, z0, x1, y1, z1);
  for (let k = 0; k + 1 < legs.length; k += 2) {
    const [ax, h, az] = legs[k]!;
    const [bx, , bz] = legs[k + 1]!;
    b.box(Math.min(ax, bx) - 0.06, 0, Math.min(az, bz) - 0.06, Math.max(ax, bx) + 0.06, h, Math.max(az, bz) + 0.06, "decor");
  }
  b.add({ k: "conveyor", x0, y0, z0, x1, y1, z1 });
}

/** Les pieds d'un tapis roulant (là où le dessin les pose) : x, hauteur, z */
export function conveyorLegs(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): [number, number, number][] {
  const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  const flat = Math.hypot(x1 - x0, z1 - z0) || 1;
  const dx = (x1 - x0) / flat;
  const dz = (z1 - z0) / flat;
  const legs = Math.max(1, Math.floor(len / 2.5));
  const out: [number, number, number][] = [];
  for (let k = 1; k <= legs; k++) {
    const t = k / (legs + 1);
    const px = x0 + (x1 - x0) * t;
    const py = y0 + (y1 - y0) * t;
    const pz = z0 + (z1 - z0) * t;
    const h = py - 0.12;
    if (h < 0.2) continue;
    for (const side of [-0.42, 0.42]) out.push([px - dz * side, h, pz + dx * side]);
  }
  return out;
}

/** Un escalier d'acier : les marches de gentleStairs, et ses rampes au bord des marches, qui arrêtent les pas */
function steelStairsAt(b: Builder, axis: "x" | "z", end: number, dir: 1 | -1, c0: number, c1: number, y0: number, y1: number) {
  gentleStairs(b, axis, end, dir, c0, c1, y0, y1, "decor");
  const n = Math.ceil((y1 - y0) / 0.2 - 1e-6);
  const rise = (y1 - y0) / n;
  const run = 0.32;
  for (let i = 0; i < n; i++) {
    const a = end - dir * (n - i) * run;
    const c = end - dir * (n - i - 1) * run;
    const lo = Math.min(a, c);
    const hi = Math.max(a, c);
    const top = y0 + (i + 1) * rise;
    for (const [w0, w1] of [
      [c0, c0 + 0.06],
      [c1 - 0.06, c1],
    ] as const) {
      if (axis === "z") b.box(w0, top, lo, w1, top + 1, hi, "decor");
      else b.box(lo, top, w0, hi, top + 1, w1, "decor");
    }
  }
  b.add({ k: "steelstairs", axis, end, dir, c0, c1, y0, y1 });
}

function carriereSide(b: Builder) {
  // Le front de taille, au nord et au sud : la paroi de la fosse
  b.box(-48, 0, 29, 0, 9.5, 30, "roche");
  b.box(-48, 0, -30, 0, 9.5, -29, "roche");

  // Au nord : les gradins. Le premier à 2,4 m, le second à 4,8 m, des escaliers taillés pour y monter
  b.box(-40, 0, 16, -8, 2.4, 29, "roche");
  b.box(-36, 2.4, 22, -14, 4.8, 29, "roche");
  gentleStairs(b, "z", 16, 1, -30, -27.4, 0, 2.4, "roche");
  gentleStairs(b, "z", 16, 1, -13.6, -11, 0, 2.4, "roche");
  gentleStairs(b, "z", 22, 1, -24, -21.4, 2.4, 4.8, "roche");
  // Des blocs au bord des gradins, pour s'abriter en haut
  boulders(b, -34, 16.9, 0.8, 0.9, 21, 2.4);
  boulders(b, -18.5, 16.9, 0.7, 0.8, 23, 2.4);
  boulders(b, -30.4, 22.8, 0.7, 0.8, 25, 4.8);
  boulders(b, -17, 22.8, 0.7, 0.8, 27, 4.8);

  // La base : la cabane du chantier, un mur de blocs taillés (trois passages), des caisses
  for (const [z0, z1] of [
    [-12, -7.2],
    [-2.6, 2.6],
    [7.2, 12],
  ] as const)
    b.box(-39.2, 0, z0, -38.4, 1.9, z1, "roche");
  b.box(-48, 0, 11.4, -39.2, 1.9, 12.2, "roche");
  b.box(-48, 0, -12.2, -39.2, 1.9, -11.4, "roche");
  b.box(-48, 0, -11.4, -47.4, 1.9, 11.4, "roche");
  flatHouse(b, -46.6, 7.4, -42.6, 10.8, {
    open: [
      { side: "s", at: -45.4, w: 1.4, kind: "door" },
      { side: "e", at: 8.6, w: 1.1, kind: "win" },
    ],
    wall: "crepi2",
  });
  b.crate(-46.2, -10.2);
  b.crate(-45, -10.2);

  // Au sud : le massif de roche et sa galerie, qu'on traverse à couvert ; des étais de bois, les rails, un wagonnet ;
  // un escalier taillé pour monter sur le massif
  b.box(-34, 0, -26, -16, 4.5, -21.5, "roche");
  b.box(-34, 0, -18.5, -16, 4.5, -14, "roche");
  b.box(-34, 3, -21.5, -16, 4.5, -18.5, "roche");
  for (const x of [-33.6, -28, -22.4, -16.4]) {
    b.box(x - 0.15, 0, -21.5, x + 0.15, 3, -21.2, "bois");
    b.box(x - 0.15, 0, -18.8, x + 0.15, 3, -18.5, "bois");
    b.box(x - 0.15, 2.8, -21.2, x + 0.15, 3, -18.8, "bois");
  }
  b.add({ k: "rail", x0: -36, x1: -14, z: -20 });
  carBoxes(b, -38, -23.6, -36, -22.2);
  b.add({ k: "minecart", x0: -38, z0: -23.6, x1: -36, z1: -22.2, color: "#6a4a32" });
  gentleStairs(b, "x", -34, 1, -16.6, -14.6, 0, 4.5, "roche");
  boulders(b, -26, -16.2, 0.6, 0.8, 29, 4.5);

  // Le fond de la fosse : le concasseur et sa plate-forme (un escalier), son tapis roulant, des tas, un camion-benne,
  // des blocs taillés
  for (const [x, z] of [
    [-9, 5],
    [-5, 5],
    [-9, 9],
    [-5, 9],
  ] as const)
    b.box(x - 0.15, 0, z - 0.15, x + 0.15, 3, z + 0.15, "decor");
  b.box(-9.2, 3, 4.8, -4.8, 3.2, 9.2, "decor");
  b.box(-8.4, 3.2, 6.2, -6, 5, 8.6, "decor");
  b.add({ k: "crusher", x0: -9.2, z0: 4.8, x1: -4.8, z1: 9.2, y: 3.2, hx0: -8.4, hz0: 6.2, hx1: -6, hz1: 8.6, top: 5, open: -1 });
  // Le garde-corps de la plate-forme, sur les trois côtés où l'escalier n'arrive pas
  b.box(-9.2, 3.2, 4.8, -9.12, 4.25, 9.2, "decor");
  b.box(-4.88, 3.2, 4.8, -4.8, 4.25, 9.2, "decor");
  b.box(-9.12, 3.2, 9.12, -4.88, 4.25, 9.2, "decor");
  steelStairsAt(b, "z", 4.9, 1, -7, -5.6, 0, 3.2);
  conveyorAt(b, -3.4, 0.6, 13, -7.2, 5.1, 8.2);
  boulders(b, -3, 13.4, 1.4, 1.6, 31);
  b.box(-31.6, 0, 3.2, -26.4, 1.96, 5.8, "decor");
  b.box(-26.4, 0, 3.4, -24.4, 2.1, 5.6, "decor");
  b.add({ k: "truck", x0: -31.6, z0: 3.2, x1: -24.4, z1: 5.8, front: 1, color: "#c9a227", kind: "benne" });
  boulders(b, -21, -6.4, 1, 1.2, 33);
  boulders(b, -34, -7.6, 0.8, 0.9, 35);
  b.box(-15, 0, -1.6, -13.6, 1.3, -0.2, "roche");
  b.box(-16.4, 0, 3.4, -15.2, 1.1, 4.8, "roche");
  b.barrel(-11.6, -9.6);
  b.barrel(-36, 13);
  b.add({ k: "patch", x0: -40, z0: -12, x1: -8, z1: 12, m: "sable" });
}

function carriere(): GameMap {
  const b = new Builder();
  b.box(-48, -1, -30, 48, 0, 30, "gravier");
  fence(b, -48, -30, 48, 30);
  // Au milieu : un gros bloc à demi taillé, d'où l'on surveille la fosse à couvert
  b.box(-1.2, 0, 2.6, 1.2, 1.2, 3.8, "roche");
  b.box(-1.2, 0, -3.8, 1.2, 1.2, -2.6, "roche");
  const spawns: [Spawn[], Spawn[]] = [[], []];
  const ffa: Spawn[] = [];
  for (const s of [1, -1] as const) {
    b.s = s;
    carriereSide(b);
    const team = s === 1 ? 0 : 1;
    spawns[team] = [
      b.spawn(-46, -3, 0, -3),
      b.spawn(-46, 3, 0, 3),
      b.spawn(-44, -6, 0, -6),
      b.spawn(-44, 5, 0, 5),
      b.spawn(-46, -7.4, 0, -7.4),
      b.spawn(-41, -9, 0, -9),
      b.spawn(-41, 0, 0, 0),
    ];
    ffa.push(
      b.spawn(-44, 0, 0, 0),
      b.spawn(-26, 19, 0, 19, 2.4),
      b.spawn(-29, -20, 0, -20),
      b.spawn(-28, -8, 0, 0),
      b.spawn(-20, 26, 0, 26, 4.8),
      b.spawn(-6, -6, 0, 0),
    );
    ffa.push(b.spawn(-12, 11, 0, 11));
  }
  b.s = 1;
  return {
    id: "carriere",
    ...MAP_NAMES.carriere,
    boxes: b.boxes,
    decor: b.decor,
    bounds: { x0: -48, z0: -30, x1: 48, z1: 30 },
    spawns,
    ffa,
    flags: [
      { x: -44, y: 0, z: 0 },
      { x: 44, y: 0, z: 0 },
    ],
    zone: { x: 0, z: 0, r: 6 },
    depots: [
      { x: 26, y: 0, z: 9 },
      { x: 20, y: 0, z: 20 },
    ],
    points: [
      { x: -18, y: 2.4, z: 19 },
      { x: 0, y: 0, z: 0 },
      { x: 18, y: 2.4, z: -19 },
    ],
    light: "midi",
  };
}

// ---------------------------------------------------------------------------
// Le Vignoble
// ---------------------------------------------------------------------------

/**
 * Un rang de vigne le long de x, coupé de passages (`gaps` : où l'on traverse) : à hauteur de hanche, il arrête les pas
 * et les balles ; les piquets, les fils, le feuillage et les grappes sont du décor
 */
function vineRow(b: Builder, x0: number, x1: number, z: number, gaps: [number, number][]) {
  const cuts = [x0, ...gaps.flat(), x1];
  for (let k = 0; k + 1 < cuts.length; k += 2) {
    const a = cuts[k]!;
    const c = cuts[k + 1]!;
    if (c - a < 0.5) continue;
    b.box(a, 0, z - 0.22, c, 1.15, z + 0.22, "decor");
    b.add({ k: "vines", x0: a, x1: c, z });
  }
}

function vignobleSide(b: Builder) {
  // La base : un mur de pierres sèches (trois passages), une charrette, des bottes de paille
  for (const [z0, z1] of [
    [-12, -7.2],
    [-2.6, 2.6],
    [7.2, 12],
  ] as const)
    b.box(-39.2, 0, z0, -38.5, 1.9, z1, "pierre");
  b.box(-48, 0, 11.4, -39.2, 1.9, 12.1, "pierre");
  b.box(-48, 0, -12.1, -39.2, 1.9, -11.4, "pierre");
  b.box(-48, 0, -11.4, -47.4, 1.9, 11.4, "pierre");
  farmCart(b, -46.6, 8.4, -44, 10, 1);
  b.box(-46.8, 0, -10.6, -45.6, 1.2, -9.4, "foin");
  b.box(-45.6, 0, -10.6, -44.4, 1.2, -9.4, "foin");

  // L'aile nord du château (de l'autre côté, l'aile sud) : deux niveaux de pierre, des fenêtres sur la cour et sur les
  // vignes ; le mur de la cour et son portail
  b.house(-10, 8, 10, 14.5, {
    floors: 2,
    open: [
      { side: "s", at: -3, w: 1.4, kind: "door" },
      { side: "s", at: 4, w: 1.4, kind: "door" },
      { side: "s", at: -7.6, w: 1.2, kind: "win" },
      { side: "s", at: 7, w: 1.2, kind: "win" },
      { side: "s", at: -8, w: 1.2, kind: "win", floor: 1 },
      { side: "s", at: -4.4, w: 1.2, kind: "win", floor: 1 },
      { side: "s", at: -0.6, w: 1.2, kind: "win", floor: 1 },
      { side: "s", at: 3, w: 1.2, kind: "win", floor: 1 },
      { side: "s", at: 6.6, w: 1.2, kind: "win", floor: 1 },
      { side: "n", at: 0, w: 1.4, kind: "door" },
      { side: "n", at: -4, w: 1.2, kind: "win" },
      { side: "n", at: 5, w: 1.2, kind: "win" },
      { side: "n", at: -7, w: 1.2, kind: "win", floor: 1 },
      { side: "n", at: -2, w: 1.2, kind: "win", floor: 1 },
      { side: "n", at: 3, w: 1.2, kind: "win", floor: 1 },
      { side: "n", at: 7.4, w: 1.2, kind: "win", floor: 1 },
      { side: "w", at: 10, w: 1.2, kind: "win" },
      { side: "w", at: 9.4, w: 1.2, kind: "win", floor: 1 },
      { side: "e", at: 10.6, w: 1.2, kind: "win", floor: 1 },
    ],
    stairs: { axis: "x", start: -9.6, dir: 1, c0: 12.7, c1: 14.1 },
    wall: "pierre",
    roof: "tuile",
    roofAxis: "x",
  });
  b.box(-10, 0, -8, -9.6, 3.2, -2, "pierre");
  b.box(-10, 0, 2, -9.6, 3.2, 8, "pierre");
  b.box(-10.1, 3.2, -8, -9.5, 3.45, 8, "tuile");
  b.tree(-5, 4.2, 7.2, 2.6);
  b.sandbags(-6.4, -5.6, -4, -5);

  // L'allée de platanes, de la base au portail : une charrette, des caisses de vendange
  for (const x of [-34, -26, -18]) {
    b.tree(x, 6.6, 8.5, 2.8);
    b.tree(x + 4, -6.6, 8.5, 2.8);
  }
  farmCart(b, -31.4, 1.4, -29, 2.8, -1);
  b.crate(-23, -2.6, 0.9, 0.7);
  b.crate(-22.1, -2.6, 0.9, 0.7);
  b.crate(-22.55, -2.6, 0.9, 0.7, 0.7);
  b.barrel(-12.4, -3.4);
  b.barrel(-36, 14);
  b.barrel(-16, -15);

  // Au nord : les rangs de vigne (des passages en quinconce), la cabane du vigneron, un chemin de terre
  const rows: [number, [number, number][]][] = [
    [
      17.4,
      [
        [-31.2, -29.6],
        [-20.8, -19.2],
      ],
    ],
    [
      20,
      [
        [-36, -34.4],
        [-25.6, -24],
        [-15.2, -13.6],
      ],
    ],
    [
      22.6,
      [
        [-31.2, -29.6],
        [-20.8, -19.2],
      ],
    ],
    [
      25.2,
      [
        [-36, -34.4],
        [-25.6, -24],
        [-15.2, -13.6],
      ],
    ],
  ];
  for (const [z, gaps] of rows) vineRow(b, -38, -8, z, gaps);
  b.house(-46, 16, -41, 21, {
    floors: 1,
    open: [
      { side: "e", at: 17.8, w: 1.4, kind: "door" },
      { side: "s", at: -44.4, w: 1.1, kind: "win" },
    ],
    wall: "pierre",
    roof: "tuile",
    roofAxis: "z",
    height: 3,
  });
  b.add({ k: "patch", x0: -40, z0: 14.6, x1: -6, z1: 16.2, m: "terre" });
  b.add({ k: "patch", x0: -38, z0: 16.4, x1: -8, z1: 26.6, m: "herbe" });

  // Au sud : le chai, une longue grange qu'on traverse d'un bout à l'autre entre les tonneaux
  b.house(-36, -27, -18, -18.5, {
    floors: 1,
    height: 4.6,
    open: [
      { side: "w", at: -24.6, w: 3, kind: "big" },
      { side: "e", at: -24.6, w: 3, kind: "big" },
      { side: "n", at: -30, w: 1.4, kind: "door" },
      { side: "n", at: -23, w: 1.4, kind: "door" },
      { side: "n", at: -33.6, w: 1.1, kind: "win" },
      { side: "n", at: -26.6, w: 1.1, kind: "win" },
      { side: "s", at: -27.4, w: 1.1, kind: "win" },
    ],
    wall: "crepi",
    roof: "tuile",
    roofAxis: "x",
  });
  for (const x of [-34, -30.4, -26.8, -23.2]) caskRack(b, x, x + 2.4, -26);
  for (const x of [-35.4, -27.8, -20.6]) caskRack(b, x, x + 2.2, -19.5);
  b.box(-21, 0, -22.6, -19.8, 1.6, -21.4, "bois");
  b.crate(-32, -22.4);
  b.lamp(-14, -16, 4.4);
  b.add({ k: "patch", x0: -36, z0: -17.8, x1: -12, z1: -15.6, m: "terre" });
}

function vignoble(): GameMap {
  const b = new Builder();
  b.box(-48, -1, -30, 48, 0, 30, "terre");
  fence(b, -48, -30, 48, 30);
  // La cour du château : le puits au milieu, une margelle qu'on enjambe
  b.box(-1.4, 0, 1.1, 1.1, 0.4, 1.4, "pierre");
  b.box(-1.1, 0, -1.4, 1.4, 0.4, -1.1, "pierre");
  b.box(1.1, 0, -1.1, 1.4, 0.4, 1.4, "pierre");
  b.box(-1.4, 0, -1.4, -1.1, 0.4, 1.1, "pierre");
  b.add({ k: "water", x0: -1.1, z0: -1.1, x1: 1.1, z1: 1.1, y: 0.1 });
  b.add({ k: "patch", x0: -9.6, z0: -8, x1: 9.6, z1: 8, m: "pave" });
  const spawns: [Spawn[], Spawn[]] = [[], []];
  const ffa: Spawn[] = [];
  for (const s of [1, -1] as const) {
    b.s = s;
    vignobleSide(b);
    const team = s === 1 ? 0 : 1;
    spawns[team] = [
      b.spawn(-46, -3, 0, -3),
      b.spawn(-46, 3, 0, 3),
      b.spawn(-44, -6, 0, -6),
      b.spawn(-43, 5.4, 0, 5.4),
      b.spawn(-46, -7, 0, -7),
      b.spawn(-41, -9, 0, -9),
      b.spawn(-41, 0, 0, 0),
    ];
    ffa.push(
      b.spawn(-44, 0, 0, 0),
      b.spawn(-26, 23.9, 0, 23.9),
      b.spawn(-28.5, -22.4, 0, -22.4),
      b.spawn(-30, -3, 0, 0),
      b.spawn(-4, 11, 0, 11),
      b.spawn(-6, -3, 0, 0),
    );
    ffa.push(b.spawn(-20, 15.4, 0, 15.4));
  }
  b.s = 1;
  return {
    id: "vignoble",
    ...MAP_NAMES.vignoble,
    boxes: b.boxes,
    decor: b.decor,
    bounds: { x0: -48, z0: -30, x1: 48, z1: 30 },
    spawns,
    ffa,
    flags: [
      { x: -44, y: 0, z: 0 },
      { x: 44, y: 0, z: 0 },
    ],
    zone: { x: 0, z: 0, r: 6 },
    depots: [
      { x: 24, y: 0, z: -21.3 },
      { x: 28, y: 0, z: 3 },
    ],
    points: [
      { x: -27, y: 0, z: 21.3 },
      { x: 0, y: 0, z: 0 },
      { x: 27, y: 0, z: -21.3 },
    ],
    light: "aube",
  };
}

// ---------------------------------------------------------------------------
// Le Cloître (une petite carte, pour 2 à 4 joueurs)
// ---------------------------------------------------------------------------

/** Une colonne de cloître : son fût, sa base et son chapiteau un peu plus larges */
function column(b: Builder, x: number, z: number) {
  b.box(x - 0.34, 0, z - 0.34, x + 0.34, 0.3, z + 0.34, "pierre");
  b.box(x - 0.24, 0.3, z - 0.24, x + 0.24, 2.45, z + 0.24, "pierre");
  b.box(x - 0.36, 2.45, z - 0.36, x + 0.36, 2.72, z + 0.36, "pierre");
}

function cloitreSide(b: Builder) {
  // La cour de la base : la porterie dans le mur d'enceinte, l'écurie, une charrette, du foin, des tonneaux
  b.block(-27, -3.2, -25.6, 3.2, 5.4, "pierre", { m: "tuile", axis: "z" });
  b.house(-27, 12, -21.6, 18, {
    floors: 1,
    height: 3.8,
    open: [
      { side: "e", at: 13.4, w: 3.2, kind: "big" },
      { side: "s", at: -24.6, w: 1.3, kind: "win" },
    ],
    wall: "bois",
    roof: "tuile",
    roofAxis: "z",
  });
  b.box(-26.6, 0, 16.2, -24.4, 1.2, 17.6, "foin");
  b.box(-26.6, 1.2, 16.9, -25.4, 2.4, 17.6, "foin");
  farmCart(b, -22.2, -7.2, -20.6, -4.6, -1);
  b.box(-23.4, 0, 5.2, -22.2, 1.2, 6.4, "foin");
  b.box(-23.4, 0, 6.4, -22.2, 1.2, 7.6, "foin");
  b.box(-23.4, 1.2, 5.8, -22.2, 2.4, 7, "foin");
  tun(b, -26.2, -6.2);
  tun(b, -25.4, -6.6);
  b.crate(-20.4, 3.4, 1.1);

  // Le dortoir, à étage, dans le coin : l'escalier contre le mur du fond, des fenêtres sur la cour et sur le potager
  b.house(-22, -18, -12.4, -12, {
    floors: 2,
    open: [
      { side: "n", at: -18.2, w: 1.4, kind: "door" },
      { side: "e", at: -16.2, w: 1.2, kind: "door" },
      { side: "n", at: -15.2, w: 1.3, kind: "win" },
      { side: "n", at: -20.8, w: 1.3, kind: "win", floor: 1 },
      { side: "n", at: -17.2, w: 1.3, kind: "win", floor: 1 },
      { side: "n", at: -14.2, w: 1.3, kind: "win", floor: 1 },
      { side: "w", at: -15.8, w: 1.3, kind: "win", floor: 1 },
      { side: "e", at: -14.4, w: 1.3, kind: "win", floor: 1 },
    ],
    stairs: { axis: "x", start: -21.6, dir: 1, c0: -17.6, c1: -16.2 },
    wall: "crepi",
    roof: "tuile",
    roofAxis: "x",
  });

  // Le potager : des planches de légumes, un muret qui le ferme côté cour (deux passages), un arbre fruitier
  for (const [x0, x1] of [
    [-19.4, -15.6],
    [-14.8, -11],
  ] as const) {
    b.box(x0, 0, -10.6, x1, 0.32, -9.2, "terre");
    b.box(x0, 0, -8.2, x1, 0.32, -6.8, "terre");
  }
  b.add({ k: "patch", x0: -19.8, z0: -11, x1: -10.6, z1: -6.2, m: "herbe" });
  b.box(-19.8, 0, -5.4, -17.4, 1.05, -4.9, "pierre");
  b.box(-15.6, 0, -5.4, -12.6, 1.05, -4.9, "pierre");
  b.tree(-20.6, -8.4, 5.8, 2.2);

  // Le chemin de la base au cloître : un abreuvoir, une caisse
  b.box(-17.2, 0, 1.6, -14.6, 0.75, 2.5, "pierre");
  b.add({ k: "water", x0: -17, z0: 1.75, x1: -14.8, z1: 2.35, y: 0.62 });
  b.crate(-13.2, -2.6, 1);

  // La cour des cuisines : le réfectoire, le puits, une pile de bois, des tonneaux à la porte
  b.house(-19.6, 12, -13.2, 18, {
    floors: 1,
    height: 4.2,
    open: [
      { side: "s", at: -17.6, w: 1.5, kind: "door" },
      { side: "e", at: 14.2, w: 1.3, kind: "door" },
      { side: "s", at: -15.2, w: 1.3, kind: "win" },
      { side: "w", at: 14.6, w: 1.3, kind: "win" },
    ],
    wall: "crepi",
    roof: "tuile",
    roofAxis: "x",
  });
  b.box(-18.4, 0, 5.4, -17.2, 0.9, 6.6, "pierre");
  b.add({ k: "spire", x0: -18.7, z0: 5.1, x1: -16.9, z1: 6.9, y: 2.1, h: 0.9, m: "tuile" });
  logPile(b, -19.2, 10.4, -15.8, 11.6, 3);
  tun(b, -12.6, 13);
  tun(b, -12.6, 14);

  // Deux bidons d'essence (la lampe de l'écurie, la forge) : au coin du réfectoire, dans la ruelle derrière la bibliothèque
  b.barrel(-19.2, 9.4);
  b.barrel(-11.2, -13.6);

  // Le clocher, au coin du cloître : une tour où l'on n'entre pas, sa flèche et son horloge
  b.box(-13, 0, 10.25, -10.25, 11, 13, "pierre");
  b.add({ k: "spire", x0: -13.3, z0: 9.95, x1: -9.95, z1: 13.3, y: 11, h: 4.6, m: "tuile" });
  b.add({ k: "clock", x: -11.6, y: 8.6, z: 10.22, nx: 0, nz: -1 });

  // La chapelle, derrière la galerie nord : des bancs bas (on les enjambe), l'autel au fond ; une porte sur la ruelle,
  // une sur la cour
  b.house(-10, 12, -1.2, 18, {
    floors: 1,
    height: 5.2,
    open: [
      { side: "s", at: -6.6, w: 1.6, kind: "door" },
      { side: "w", at: 14.4, w: 1.4, kind: "door" },
      { side: "s", at: -3.6, w: 1.2, kind: "win" },
      { side: "s", at: -9.3, w: 1.1, kind: "win" },
      { side: "e", at: 14.4, w: 1.4, kind: "win" },
    ],
    wall: "pierre",
    roof: "tuile",
    roofAxis: "x",
  });
  for (const z of [13.6, 15.2]) b.box(-8.6, 0, z, -4.4, 0.42, z + 0.5, "planche");
  b.box(-2.9, 0, 13.6, -1.9, 1, 16.4, "pierre");

  // La bibliothèque, à étage, derrière la galerie sud : on lit en haut, on tire par les fenêtres
  b.house(-10, -18, -1.2, -12, {
    floors: 2,
    open: [
      { side: "n", at: -6.6, w: 1.4, kind: "door" },
      { side: "w", at: -15.6, w: 1.2, kind: "door" },
      { side: "n", at: -9.2, w: 1.2, kind: "win" },
      { side: "n", at: -3.4, w: 1.2, kind: "win" },
      { side: "n", at: -8.8, w: 1.3, kind: "win", floor: 1 },
      { side: "n", at: -5.4, w: 1.3, kind: "win", floor: 1 },
      { side: "n", at: -2.6, w: 1.3, kind: "win", floor: 1 },
      { side: "e", at: -16, w: 1.3, kind: "win", floor: 1 },
      { side: "w", at: -16.8, w: 1.3, kind: "win", floor: 1 },
    ],
    stairs: { axis: "x", start: -9.6, dir: 1, c0: -17.6, c1: -16.2 },
    wall: "crepi2",
    roof: "tuile",
    roofAxis: "x",
  });
  b.box(-5.2, 0, -17.6, -1.6, 2.1, -17.2, "planche");

  // Le cloître : le mur de la galerie ouest (sa porte au milieu), les murs nord et sud jusqu'au milieu (une porte chacun)
  b.wall("z", -10.25, 10.25, -10, 0.5, 0, 4, [{ a: -1.1, b: 1.1, y0: 0, y1: 2.7 }], "pierre");
  b.wall("x", -9.75, 0, 10, 0.5, 0, 4, [{ a: -5.9, b: -4.5, y0: 0, y1: 2.5 }], "pierre");
  b.wall("x", -9.75, 0, -10, 0.5, 0, 4, [{ a: -5.9, b: -4.5, y0: 0, y1: 2.5 }], "pierre");
  // Les arcades : des colonnes tous les deux mètres, leur linteau
  for (const z of [-7, -5, -3, -1, 1, 3, 5, 7]) column(b, -7, z);
  for (const x of [-5, -3, -1]) {
    column(b, x, 7);
    column(b, x, -7);
  }
  b.box(-7.36, 2.72, -7.36, -6.64, 3.05, 7.36, "pierre");
  b.box(-6.64, 2.72, 6.64, 0, 3.05, 7.36, "pierre");
  b.box(-6.64, 2.72, -7.36, 0, 3.05, -6.64, "pierre");
  // La toiture de la galerie ouest (celles du nord et du sud font toute la longueur)
  b.box(-10.25, 3.05, -6.64, -6.64, 3.3, 6.64, "tuile");
  b.add({ k: "roof", x0: -10.6, z0: -10.6, x1: -6.4, z1: 10.6, y: 3.3, h: 1.1, axis: "z", m: "tuile", wall: "pierre" });
  b.add({ k: "patch", x0: -9.75, z0: -9.75, x1: -7.4, z1: 9.75, m: "pierre" });
}

function cloitre(): GameMap {
  const b = new Builder();
  b.box(-27, -1, -18, 27, 0, 18, "pave");
  fence(b, -27, -18, 27, 18);
  // Le mur d'enceinte de l'abbaye, tout autour
  b.box(-27, 0, -18, 27, 3.4, -17.6, "pierre");
  b.box(-27, 0, 17.6, 27, 3.4, 18, "pierre");
  b.box(-27, 0, -17.6, -26.6, 3.4, 17.6, "pierre");
  b.box(26.6, 0, -17.6, 27, 3.4, 17.6, "pierre");
  // Les galeries nord et sud, d'un bout à l'autre
  b.box(-10.25, 3.05, 6.64, 10.25, 3.3, 10.25, "tuile");
  b.box(-10.25, 3.05, -10.25, 10.25, 3.3, -6.64, "tuile");
  b.add({ k: "roof", x0: -10.6, z0: 6.4, x1: 10.6, z1: 10.6, y: 3.3, h: 1.1, axis: "x", m: "tuile", wall: "pierre" });
  b.add({ k: "roof", x0: -10.6, z0: -10.6, x1: 10.6, z1: -6.4, y: 3.3, h: 1.1, axis: "x", m: "tuile", wall: "pierre" });
  b.add({ k: "patch", x0: -7.4, z0: 7.4, x1: 7.4, z1: 9.75, m: "pierre" });
  b.add({ k: "patch", x0: -7.4, z0: -9.75, x1: 7.4, z1: -7.4, m: "pierre" });
  // Le jardin du cloître : l'herbe, quatre parterres, deux arbres, deux haies basses, la fontaine au milieu (sa
  // margelle s'enjambe)
  b.add({ k: "patch", x0: -6.64, z0: -6.64, x1: 6.64, z1: 6.64, m: "herbe" });
  for (const [x0, z0] of [
    [-5.9, 1.9],
    [1.9, 1.9],
    [-5.9, -5.9],
    [1.9, -5.9],
  ] as const)
    b.box(x0, 0, z0, x0 + 4, 0.3, z0 + 4, "terre");
  b.tree(-3.9, 3.9, 6.2, 2.4);
  b.tree(3.9, -3.9, 6.2, 2.4);
  b.box(1.9, 0, 1.9, 5.9, 0.95, 2.45, "herbe");
  b.box(5.35, 0, 2.45, 5.9, 0.95, 5.9, "herbe");
  b.box(-5.9, 0, -2.45, -1.9, 0.95, -1.9, "herbe");
  b.box(-5.9, 0, -5.9, -5.35, 0.95, -2.45, "herbe");
  b.box(-1.5, 0, 1.2, 1.2, 0.42, 1.5, "pierre");
  b.box(-1.2, 0, -1.5, 1.5, 0.42, -1.2, "pierre");
  b.box(1.2, 0, -1.2, 1.5, 0.42, 1.5, "pierre");
  b.box(-1.5, 0, -1.5, -1.2, 0.42, 1.2, "pierre");
  b.add({ k: "water", x0: -1.2, z0: -1.2, x1: 1.2, z1: 1.2, y: 0.3 });
  // Au fond des deux recoins, derrière la chapelle : un banc de pierre
  b.box(-0.9, 0, 16.7, 0.9, 0.45, 17.2, "pierre");
  b.box(-0.9, 0, -17.2, 0.9, 0.45, -16.7, "pierre");

  const spawns: [Spawn[], Spawn[]] = [[], []];
  const ffa: Spawn[] = [];
  for (const s of [1, -1] as const) {
    b.s = s;
    cloitreSide(b);
    const team = s === 1 ? 0 : 1;
    spawns[team] = [
      b.spawn(-24.8, -2.4, 0, -2.4),
      b.spawn(-24.8, 2.4, 0, 2.4),
      b.spawn(-23.2, -9.6, 0, -6),
      b.spawn(-24, 9.6, 0, 6),
      b.spawn(-21.4, 0, 0, 0),
    ];
    ffa.push(
      b.spawn(-23.6, 0, 0, 0),
      b.spawn(-15.2, 8.2, 0, 0),
      b.spawn(-4.2, 11.1, 0, 11.1),
      b.spawn(-8.5, -4.6, 0, 0),
      b.spawn(-15.4, -2.6, 0, 0),
      b.spawn(-16.8, -14.8, -16.8, 0),
    );
  }
  b.s = 1;
  return {
    id: "cloitre",
    ...MAP_NAMES.cloitre,
    boxes: b.boxes,
    decor: b.decor,
    bounds: { x0: -27, z0: -18, x1: 27, z1: 18 },
    spawns,
    ffa,
    flags: [
      { x: -24.2, y: 0, z: 0 },
      { x: 24.2, y: 0, z: 0 },
    ],
    zone: { x: 0, z: 0, r: 5 },
    depots: [
      { x: 11.6, y: 0, z: -15.4 },
      { x: 11.4, y: 0, z: 3.6 },
    ],
    points: [
      { x: -14.6, y: 0, z: 7.4 },
      { x: 0, y: 0, z: 0 },
      { x: 14.6, y: 0, z: -7.4 },
    ],
    light: "soir",
  };
}

// ---------------------------------------------------------------------------
// Le Fortin (une petite carte, pour 2 à 4 joueurs)
// ---------------------------------------------------------------------------

/** Des créneaux sur le bord d'un rempart : un merlon tous les 1,8 m, centrés sur `centers`, le long de `axis` */
function merlons(b: Builder, axis: "x" | "z", centers: number[], c0: number, c1: number, y: number) {
  for (const a of centers) {
    if (axis === "x") b.box(a - 0.5, y, c0, a + 0.5, y + 0.95, c1, "pierre");
    else b.box(c0, y, a - 0.5, c1, y + 0.95, a + 0.5, "pierre");
  }
}

/** Les rampes : de -10,8 à 10,8, tous les 1,8 m (le même dessin des deux côtés du demi-tour) */
const MERLONS_X = Array.from({ length: 13 }, (_, k) => -10.8 + k * 1.8);

function fortinSide(b: Builder) {
  // Le rempart ouest, sa porte au milieu (le chemin de ronde passe au-dessus), ses créneaux côté dehors
  b.box(-12, 0, -6.5, -10, 3.2, -1.6, "pierre");
  b.box(-12, 0, 1.6, -10, 3.2, 6.5, "pierre");
  b.box(-12, 2.8, -1.6, -10, 3.2, 1.6, "pierre");
  merlons(b, "z", [-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4], -12, -11.5, 3.2);
  // Le bastion du nord-ouest : une plate-forme au niveau du chemin de ronde, crénelée, qui voit le rivage
  b.box(-16, 0, 6.5, -12, 3.2, 11, "pierre");
  merlons(b, "z", [7.3, 9.1, 10.5], -16, -15.5, 3.2);
  merlons(b, "x", [-15.3, -13.5], 10.5, 11, 3.2);
  // L'escalier qui monte au chemin de ronde, contre le rempart nord
  gentleStairs(b, "x", -6.6, -1, 5.3, 6.5, 0, 3.2, "pierre");

  // La poudrière : une petite salle voûtée, une porte sur la cour ; des tonneaux et des caisses de boulets
  b.house(-9.4, 1.8, -5.2, 4.9, {
    floors: 1,
    height: 3,
    open: [{ side: "s", at: -7.9, w: 1.3, kind: "door" }],
    wall: "pierre",
    roof: "tuile",
    roofAxis: "x",
  });
  caskRack(b, -8.6, -5.4, -4.2);
  b.crate(-3.6, -4.6, 1.1);
  b.crate(-3.6, -3.5, 1.1, 2.2);
  b.add({ k: "patch", x0: -9.8, z0: -6.3, x1: 0, z1: 6.3, m: "pave" });

  // La batterie, à la base : le corps de garde, des sacs de sable en arc, une charrette de munitions, des caisses
  b.house(-27, -15, -22, -10.5, {
    floors: 1,
    height: 3.2,
    open: [
      { side: "n", at: -25.6, w: 1.3, kind: "door" },
      { side: "e", at: -13.6, w: 1.2, kind: "win" },
      { side: "n", at: -23.6, w: 1.1, kind: "win" },
    ],
    wall: "crepi",
    roof: "tuile",
    roofAxis: "x",
  });
  b.sandbags(-19.6, -5.6, -19, -2.2);
  b.sandbags(-19.6, 2.2, -19, 5.6);
  b.sandbags(-22.6, 7.2, -20.4, 7.8);
  b.sandbags(-22.6, -7.8, -20.4, -7.2);
  farmCart(b, -26.6, 4.2, -25, 6.8, 1);
  b.crate(-22.6, -5.4);
  b.crate(-22.6, -4.2, 1.2, 2.4);
  tun(b, -26.4, -7.4);
  b.add({ k: "patch", x0: -24, z0: -1.3, x1: -12, z1: 1.3, m: "terre" });

  // Le rivage au nord du fort : des rochers, le chemin de terre ; deux bidons de pétrole (la lanterne du phare)
  boulders(b, -20.5, 15.4, 1.7, 1.9, 7);
  boulders(b, -8, 16.1, 1.4, 1.5, 11);
  boulders(b, -13, 14.9, 1.1, 1.2, 13);
  b.add({ k: "patch", x0: -26, z0: 11.6, x1: -2, z1: 13.6, m: "terre" });
  b.barrel(-22.6, 12.8);
  // Le flanc sud : la lande, des rochers, un arbre penché par le vent ; un bidon contre le mur du fort
  boulders(b, -20.5, -15.6, 1.8, 2.2, 5);
  boulders(b, -6, -15.8, 1.5, 1.6, 9);
  b.tree(-16.5, -15.4, 5.6, 2.3);
  b.barrel(-13, -9.4);
}

function fortin(): GameMap {
  const b = new Builder();
  b.box(-28, -1, -18, 28, 0, 18, "herbe");
  fence(b, -28, -18, 28, 18);
  // La mer au nord, au pied de la digue
  b.add({ k: "water", x0: -300, z0: 18, x1: 300, z1: 320, y: -1.3 });
  b.add({ k: "quay", x0: -28, x1: 28, z: 18, y0: -2.5, y1: 0 });
  // Les remparts nord et sud, d'un bout à l'autre, crénelés côté dehors
  b.box(-12, 0, 6.5, 12, 3.2, 8.5, "pierre");
  b.box(-12, 0, -8.5, 12, 3.2, -6.5, "pierre");
  merlons(b, "x", MERLONS_X, 8, 8.5, 3.2);
  merlons(b, "x", MERLONS_X, -8.5, -8, 3.2);
  // La cour : le puits au milieu (sa margelle s'enjambe)
  b.box(-1.4, 0, 1.1, 1.1, 0.4, 1.4, "pierre");
  b.box(-1.1, 0, -1.4, 1.4, 0.4, -1.1, "pierre");
  b.box(1.1, 0, -1.1, 1.4, 0.4, 1.4, "pierre");
  b.box(-1.4, 0, -1.4, -1.1, 0.4, 1.1, "pierre");
  b.add({ k: "water", x0: -1.1, z0: -1.1, x1: 1.1, z1: 1.1, y: 0.1 });

  const spawns: [Spawn[], Spawn[]] = [[], []];
  const ffa: Spawn[] = [];
  for (const s of [1, -1] as const) {
    b.s = s;
    fortinSide(b);
    const team = s === 1 ? 0 : 1;
    spawns[team] = [
      b.spawn(-25.6, -2.6, 0, -2.6),
      b.spawn(-25.6, 2.6, 0, 2.6),
      b.spawn(-23.4, -7.2, 0, -4),
      b.spawn(-23.4, 8.4, 0, 6),
      b.spawn(-21.4, 0, 0, 0),
    ];
    ffa.push(
      b.spawn(-23.5, 0, 0, 0),
      b.spawn(-17, 10.2, 0, 10.2),
      b.spawn(-16.6, -12.4, 0, -6),
      b.spawn(-6.8, -2.4, 0, 0),
      b.spawn(-3, 12.4, 0, 12.4),
    );
  }
  b.s = 1;
  return {
    id: "fortin",
    ...MAP_NAMES.fortin,
    boxes: b.boxes,
    decor: b.decor,
    bounds: { x0: -28, z0: -18, x1: 28, z1: 18 },
    spawns,
    ffa,
    flags: [
      { x: -24.5, y: 0, z: 0 },
      { x: 24.5, y: 0, z: 0 },
    ],
    zone: { x: 0, z: 0, r: 5 },
    depots: [
      { x: 12.6, y: 0, z: -12 },
      { x: 13.4, y: 0, z: 11.5 },
    ],
    points: [
      { x: -15.5, y: 0, z: 12.6 },
      { x: 0, y: 0, z: 0 },
      { x: 15.5, y: 0, z: -12.6 },
    ],
    light: "aube",
    sea: true,
  };
}

const BUILD: Record<MapId, () => GameMap> = {
  hameau,
  gare,
  port,
  col,
  ruines,
  desert,
  usine,
  aerodrome,
  carriere,
  vignoble,
  cloitre,
  fortin,
};
const cache = new Map<MapId, GameMap>();

/**
 * Là où un objet dessiné est plein à hauteur d'homme, là où l'on buterait dedans : chacun de ces points doit tomber
 * dans une boîte qui arrête les pas, sinon on passe à travers ce qu'on voit. (Les maisons, les murs, les conteneurs, les
 * wagons sont faits de leurs boîtes ; les toits, les sols peints, les rails ne se traversent pas à pied.)
 */
export function decorSolids(d: Decor): [number, number, number][] {
  const mid = (a: number, b: number) => (a + b) / 2;
  switch (d.k) {
    case "tree":
      return [
        [d.x, 1, d.z],
        [d.x + 0.3, 1, d.z],
        [d.x - 0.3, 1, d.z],
        [d.x, 1, d.z + 0.3],
        [d.x, 1, d.z - 0.3],
      ];
    case "pine":
    case "palm":
    case "lamp":
    case "windsock":
    case "tower":
    case "chimney":
      return [[d.x, 1, d.z]];
    case "tun":
      return [[d.x, 0.5, d.z]];
    case "wire":
      return [
        [d.x0, 0.5, d.z0],
        [d.x1, 0.5, d.z1],
      ];
    case "car":
    case "tram":
    case "forklift":
    case "minecart":
    case "truck":
    case "cart":
    case "stall":
    case "baggage":
    case "saw":
    case "logs":
    case "twall":
    case "shelter":
      return [[mid(d.x0, d.x1), 0.3, mid(d.z0, d.z1)]];
    case "casks":
    case "vines":
      return [[mid(d.x0, d.x1), 0.5, d.z]];
    case "tankcar":
      return [[mid(d.x0, d.x1), 1.5, d.z]];
    case "tank":
      return d.y + 0.2 - d.r < 1.8 ? [[mid(d.x0, d.x1), d.y + 0.2, d.z]] : [];
    case "plane": {
      const alongX = d.dir === "+x" || d.dir === "-x";
      const s = d.dir === "+x" || d.dir === "+z" ? 1 : -1;
      const at = (a: number, c: number, y: number): [number, number, number] => (alongX ? [d.x + a, y, d.z + c] : [d.x + c, y, d.z + a]);
      return [at(0, 0, 1.2), at(s * 0.6, d.span * 0.45, 1.2), at(s * 0.6, -d.span * 0.45, 1.2)];
    }
    case "hangar":
      return [
        [mid(d.x0, d.x1), 1, d.z0 + 0.2],
        [mid(d.x0, d.x1), 1, d.z1 - 0.2],
      ];
    case "conveyor": {
      // Le tapis, partout où il passe à hauteur d'homme
      const out: [number, number, number][] = [];
      for (let k = 1; k < 10; k++) {
        const t = k / 10;
        const y = d.y0 + (d.y1 - d.y0) * t;
        if (y > 0.25 && y < 1.7) out.push([d.x0 + (d.x1 - d.x0) * t, y - 0.05, d.z0 + (d.z1 - d.z0) * t]);
      }
      for (const [x, h, z] of conveyorLegs(d.x0, d.y0, d.z0, d.x1, d.y1, d.z1)) out.push([x, Math.min(1, h / 2), z]);
      return out;
    }
    case "crusher": {
      const out: [number, number, number][] = [
        [d.x0 + 0.2, 1, d.z0 + 0.2],
        [d.x1 - 0.2, 1, d.z1 - 0.2],
        [mid(d.hx0, d.hx1), d.top - 0.6, mid(d.hz0, d.hz1)],
      ];
      // Le garde-corps : les deux côtés et le fond (l'escalier arrive par le côté `open`)
      const y = d.y + 0.6;
      out.push([d.x0 + 0.04, y, mid(d.z0, d.z1)], [d.x1 - 0.04, y, mid(d.z0, d.z1)]);
      out.push([mid(d.x0, d.x1), y, d.open < 0 ? d.z1 - 0.04 : d.z0 + 0.04]);
      return out;
    }
    case "steelstairs": {
      // Les rampes, au bord des marches, à mi-hauteur au-dessus de la marche du milieu
      const n = Math.ceil((d.y1 - d.y0) / 0.2 - 1e-6);
      const run = 0.32;
      const i = Math.floor(n / 2);
      const u = (i + 0.5) * run;
      const a = d.end - d.dir * (n * run - u);
      const y = d.y0 + ((i + 1) * (d.y1 - d.y0)) / n + 0.5;
      return [d.c0 + 0.03, d.c1 - 0.03].map((w) => (d.axis === "z" ? [w, y, a] : [a, y, w]) as [number, number, number]);
    }
    default:
      return [];
  }
}

/** Une carte, construite une fois pour toutes */
export function getMap(id: MapId): GameMap {
  let m = cache.get(id);
  if (!m) {
    m = BUILD[id]();
    cache.set(id, m);
  }
  return m;
}

export function isMapId(v: unknown): v is MapId {
  return typeof v === "string" && (MAP_IDS as string[]).includes(v);
}
