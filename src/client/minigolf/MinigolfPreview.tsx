// L'illustration du minigolf sur l'accueil : une image du jeu lui-même, rendue par sa 3D (la page de travail
// /dev/minigolf?affiche) — au Jardin du château, devant la fontaine, Marcel, l'Habitué de Culbute, casquette et gilet
// tricoté, vient de frapper : la balle file vers le pont de bois, les jets d'eau, le drapeau et le château au fond. Deux
// cadrages, comme Culbute : large pour les tablettes et les téléphones, haut pour l'ordinateur (le navigateur ne charge
// que le sien). La 3D ne se charge qu'à table.
//
// Par-dessus, en SVG au repère de chaque image (calé comme object-fit: cover), ce qui vit : l'eau qui court le long des
// jets et ses ronds dans le bassin, des éclats de soleil sur l'eau, la balle qui file, le drapeau qui ondule, deux
// oiseaux qui passent ; et la caméra s'approche lentement de la fontaine (minigolfPreview.css). Les positions viennent de
// la scène elle-même : les jets, la balle et le drapeau projetés par la caméra de l'affiche.

import type { CSSProperties } from "react";
import "./minigolfPreview.css";

type P = [number, number];

interface Poster {
  src: string;
  w: number;
  h: number;
  /** Les jets d'eau visibles : cinq points de chacun, du bord du bassin à sa chute (projetés depuis la scène) */
  jets: [P, P, P, P, P][];
  ball: P;
  /** Le tissu du drapeau : x0, y0, x1, y1 */
  flag: [number, number, number, number];
  /** Des éclats de soleil sur l'eau */
  glints: P[];
  /** L'échelle des traits (1 : l'image large) */
  k: number;
  /** Le ciel où passent les oiseaux : hauteur de vol */
  sky: [number, number];
}

const WIDE: Poster = {
  src: "/minigolf-affiche-large.webp",
  w: 1600,
  h: 800,
  jets: [
    [
      [1328, 663],
      [1277, 543],
      [1228, 501],
      [1182, 527],
      [1140, 612],
    ],
    [
      [983, 671],
      [994, 547],
      [1003, 504],
      [1011, 529],
      [1017, 614],
    ],
    [
      [727, 612],
      [776, 516],
      [824, 483],
      [869, 511],
      [912, 594],
    ],
    [
      [725, 553],
      [766, 482],
      [807, 460],
      [850, 488],
      [894, 569],
    ],
    [
      [867, 523],
      [886, 464],
      [907, 447],
      [929, 475],
      [952, 553],
    ],
    [
      [1064, 521],
      [1061, 463],
      [1058, 445],
      [1054, 474],
      [1049, 552],
    ],
    [
      [1269, 545],
      [1241, 478],
      [1211, 456],
      [1178, 485],
      [1144, 565],
    ],
    [
      [1410, 599],
      [1355, 509],
      [1299, 478],
      [1243, 506],
      [1188, 590],
    ],
  ],
  ball: [737, 616],
  flag: [1262, 274, 1321, 314],
  glints: [
    [800, 575],
    [1105, 598],
    [1262, 584],
    [940, 600],
  ],
  k: 1,
  sky: [70, 210],
};

const TALL: Poster = {
  src: "/minigolf-affiche-haute.webp",
  w: 1000,
  h: 1075,
  jets: [
    [
      [1022, 717],
      [983, 622],
      [941, 586],
      [897, 604],
      [854, 670],
    ],
    [
      [769, 740],
      [770, 637],
      [768, 597],
      [764, 613],
      [757, 678],
    ],
    [
      [520, 689],
      [559, 604],
      [595, 573],
      [629, 593],
      [660, 660],
    ],
    [
      [469, 621],
      [508, 558],
      [547, 538],
      [587, 563],
      [626, 632],
    ],
    [
      [570, 579],
      [593, 527],
      [616, 514],
      [640, 541],
      [664, 611],
    ],
    [
      [740, 569],
      [744, 520],
      [746, 508],
      [747, 536],
      [746, 606],
    ],
    [
      [924, 592],
      [907, 537],
      [885, 522],
      [860, 548],
      [832, 618],
    ],
    [
      [1057, 648],
      [1018, 576],
      [975, 552],
      [929, 575],
      [880, 644],
    ],
  ],
  ball: [580, 710],
  flag: [903, 338, 958, 375],
  glints: [
    [560, 650],
    [700, 678],
    [905, 662],
    [640, 640],
  ],
  k: 0.85,
  sky: [60, 200],
};

/** À partir de cette largeur, la fiche a deux colonnes et le décor est haut (app.css) */
const TALL_FROM = "(min-width: 821px)";

/**
 * Le chemin d'un jet : la parabole qui passe par son pied, son sommet et sa chute, prise un peu au-dessus de son pied
 * (caché derrière la margelle du bassin sur l'image)
 */
function jetPath([a, , m, , b]: [P, P, P, P, P]): string {
  const T0 = 0.14;
  const cx = 2 * m[0] - (a[0] + b[0]) / 2;
  const cy = 2 * m[1] - (a[1] + b[1]) / 2;
  // La courbe de T0 à 1 : son début, et son point de contrôle (de Casteljau)
  const at = (t: number, u: number, c: number, v: number) => (1 - t) * (1 - t) * u + 2 * (1 - t) * t * c + t * t * v;
  const sx = at(T0, a[0], cx, b[0]);
  const sy = at(T0, a[1], cy, b[1]);
  const qx = (1 - T0) * cx + T0 * b[0];
  const qy = (1 - T0) * cy + T0 * b[1];
  return `M${sx.toFixed(1)} ${sy.toFixed(1)}Q${qx.toFixed(1)} ${qy.toFixed(1)} ${b[0]} ${b[1]}`;
}

/** Un éclat à quatre branches */
function glint(x: number, y: number, r: number): string {
  const t = r * 0.22;
  return `M${x} ${y - r}L${x + t} ${y - t}L${x + r} ${y}L${x + t} ${y + t}L${x} ${y + r}L${x - t} ${y + t}L${x - r} ${y}L${x - t} ${y - t}Z`;
}

function Life({ p, className }: { p: Poster; className: string }) {
  const k = p.k;
  const [bx, by] = p.ball;
  const [f0, f1, f2, f3] = p.flag;
  return (
    <svg className={`mg-pv-life ${className}`} viewBox={`0 0 ${p.w} ${p.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <clipPath id={`mg-pv-cloth-${className}`}>
          <rect x={f0} y={f1} width={f2 - f0} height={f3 - f1} />
        </clipPath>
        <linearGradient id={`mg-pv-fold-${className}`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0" />
          <stop offset="0.25" stopColor="#000" stopOpacity="0.28" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.72" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`mg-pv-ball-${className}`}>
          <stop offset="0" stopColor="#fffef6" stopOpacity="0.9" />
          <stop offset="1" stopColor="#fff6d0" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* L'eau qui court le long des jets, et ses ronds là où elle retombe */}
      {p.jets.map((j, i) => (
        <path
          key={`j${i}`}
          className="mg-pv-jet"
          d={jetPath(j)}
          strokeWidth={3.2 * k}
          style={{ animationDelay: `${-((i * 0.37) % 1.1)}s` } as CSSProperties}
        />
      ))}
      {p.jets.map((j, i) => (
        <ellipse
          key={`r${i}`}
          className="mg-pv-ripple"
          cx={j[4][0]}
          cy={j[4][1]}
          rx={17 * k}
          ry={4.6 * k}
          strokeWidth={1.8 * k}
          style={{ animationDelay: `${-((i * 0.53) % 1.6)}s` } as CSSProperties}
        />
      ))}

      {/* Des éclats de soleil sur l'eau */}
      {p.glints.map(([x, y], i) => (
        <path key={`g${i}`} className="mg-pv-glint" d={glint(x, y, 9 * k)} style={{ animationDelay: `${-i * 1.3}s` } as CSSProperties} />
      ))}

      {/* La balle qui file vers la fontaine : sa lueur et ses traits de vitesse */}
      <circle className="mg-pv-ballglow" cx={bx} cy={by} r={26 * k} fill={`url(#mg-pv-ball-${className})`} />
      {[-7, 0, 7].map((dy, i) => (
        <line
          key={`s${i}`}
          className="mg-pv-streak"
          x1={bx - 22 * k}
          y1={by + dy * k}
          x2={bx - (70 + i * 14) * k}
          y2={by + dy * k + 4 * k}
          strokeWidth={2.4 * k}
          style={{ animationDelay: `${-i * 0.18}s` } as CSSProperties}
        />
      ))}

      {/* Le drapeau ondule : des plis de lumière et d'ombre qui le traversent */}
      <g clipPath={`url(#mg-pv-cloth-${className})`}>
        <rect
          className="mg-pv-fold"
          x={f0 - (f2 - f0)}
          y={f1}
          width={(f2 - f0) * 2}
          height={f3 - f1}
          fill={`url(#mg-pv-fold-${className})`}
        />
      </g>

      {/* Deux oiseaux qui traversent le ciel */}
      {[0, 1].map((i) => (
        <g key={`b${i}`} className={`mg-pv-bird is-${i}`} style={{ "--run": `${-p.w * 1.1}px` } as CSSProperties}>
          <g transform={`translate(${p.w * (0.62 + i * 0.12)} ${p.sky[i]})`}>
            <path className="mg-pv-wing" d={`M${-14 * k} 0Q${-7 * k} ${-8 * k} 0 0Q${7 * k} ${-8 * k} ${14 * k} 0`} strokeWidth={2.6 * k} />
          </g>
        </g>
      ))}
    </svg>
  );
}

export function MinigolfPreview() {
  return (
    <div className="mg-preview" aria-hidden="true">
      <div className="mg-preview-frame">
        <picture>
          <source media={TALL_FROM} srcSet={TALL.src} width={TALL.w} height={TALL.h} />
          <img src={WIDE.src} width={WIDE.w} height={WIDE.h} alt="" loading="lazy" decoding="async" />
        </picture>
        <Life p={WIDE} className="is-wide" />
        <Life p={TALL} className="is-tall" />
      </div>
    </div>
  );
}
