// L'illustration de L'ultime épreuve sur l'accueil : une image du jeu lui-même, rendue par sa 3D (la page d'aperçu
// locale, ?affiche) — la foule figée de dos devant le grand Tournesol qui la fixe de ses yeux rouges, Carillon qui plane.
// Deux cadrages : large pour les tablettes et les téléphones, haut pour l'ordinateur (le navigateur ne charge que le
// sien). La 3D ne se charge qu'à table.
//
// Par-dessus, en SVG au repère de chaque image (calé comme object-fit: cover), ce qui vit : le Tournesol crache sa
// boule de peinture, qui file en cloche jusqu'à un candidat et éclate en gerbe rose ; ses yeux s'allument au moment de
// cracher ; Carillon tinte ; des confettis tombent et la lumière du soir respire (courPreview.css). Les positions viennent
// de la scène elle-même : la bouche, le vol de la boule, les yeux et la cloche, projetés par la caméra de l'affiche.
// Tout s'arrête hors de l'écran et avec « Effets réduits » (banners.css).

import type { CSSProperties } from "react";
import "./courPreview.css";

type P = [number, number];

interface Poster {
  src: string;
  w: number;
  h: number;
  /** Le vol de la boule : onze points, de la bouche du Tournesol au candidat visé */
  arc: P[];
  eyes: [P, P];
  bell: P;
  /** L'échelle des traits (1 : l'image large) */
  k: number;
  name: string;
}

const WIDE: Poster = {
  src: "/cour-affiche-large.webp",
  w: 1600,
  h: 800,
  arc: [
    [785, 267],
    [796, 213],
    [808, 156],
    [822, 104],
    [839, 64],
    [859, 43],
    [884, 49],
    [917, 92],
    [959, 184],
    [1018, 339],
    [1104, 588],
  ],
  eyes: [
    [766, 235],
    [803, 236],
  ],
  bell: [1387, 197],
  k: 1,
  name: "wide",
};

const TALL: Poster = {
  src: "/cour-affiche-haute.webp",
  w: 1000,
  h: 1075,
  arc: [
    [491, 428],
    [500, 372],
    [510, 313],
    [522, 259],
    [536, 217],
    [554, 193],
    [576, 199],
    [605, 244],
    [646, 345],
    [704, 526],
    [798, 838],
  ],
  eyes: [
    [471, 395],
    [510, 395],
  ],
  bell: [697, 188],
  k: 0.9,
  name: "tall",
};

/** À partir de cette largeur, la fiche a deux colonnes et le décor est haut (app.css) */
const TALL_FROM = "(min-width: 821px)";

/**
 * Le vol de la boule, en étapes CSS : elle quitte la bouche, monte en cloche et retombe sur le candidat (de 0 à 44 % du
 * cycle), puis disparaît dans sa gerbe ; le reste du cycle, rien (le Tournesol regarde).
 */
function flightKeyframes(p: Poster): string {
  const steps = p.arc
    .map(([x, y], i) => {
      const at = (i / (p.arc.length - 1)) * 44;
      return `${at.toFixed(1)}% { transform: translate(${x}px, ${y}px); opacity: ${i === 0 ? 0 : 1}; }`;
    })
    .join("\n");
  const [ex, ey] = p.arc[p.arc.length - 1]!;
  return `@keyframes cg-pv-fly-${p.name} {
${steps}
44.5%, 100% { transform: translate(${ex}px, ${ey}px); opacity: 0; }
}`;
}

/** Une gerbe de peinture : huit gouttes autour du point d'impact */
const SPLASH = Array.from({ length: 8 }, (_, i) => {
  const a = (i / 8) * Math.PI * 2 + 0.3;
  return [Math.cos(a), Math.sin(a) * 0.7 - 0.25] as P;
});

function Life({ p, className }: { p: Poster; className: string }) {
  const k = p.k;
  const [ex, ey] = p.arc[p.arc.length - 1]!;
  const [bx, by] = p.bell;
  return (
    <svg className={`cg-pv-life ${className}`} viewBox={`0 0 ${p.w} ${p.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <style>{flightKeyframes(p)}</style>
      <defs>
        <radialGradient id={`cg-pv-paint-${p.name}`} cx="0.35" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#ffb3d1" />
          <stop offset="0.45" stopColor="#ff3f86" />
          <stop offset="1" stopColor="#c21f5e" />
        </radialGradient>
        <radialGradient id={`cg-pv-glow-${p.name}`}>
          <stop offset="0" stopColor="#ff2a3c" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ff2a3c" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Les yeux rouges s'allument au moment de cracher */}
      {p.eyes.map(([x, y], i) => (
        <circle key={`e${i}`} className="cg-pv-eye" cx={x} cy={y} r={16 * k} fill={`url(#cg-pv-glow-${p.name})`} />
      ))}

      {/* La boule de peinture et sa traînée de gouttes */}
      {[4, 3, 2, 1, 0].map((j) => (
        <g
          key={`b${j}`}
          className="cg-pv-ball"
          style={{ animationName: `cg-pv-fly-${p.name}`, animationDelay: `${-j * 0.045}s`, opacity: 0 } as CSSProperties}
        >
          <circle r={(j === 0 ? 15 : 12 - j * 1.6) * k} fill={`url(#cg-pv-paint-${p.name})`} opacity={j === 0 ? 1 : 0.6 - j * 0.1} />
        </g>
      ))}

      {/* La gerbe rose là où elle éclate */}
      <g transform={`translate(${ex} ${ey})`}>
        <ellipse className="cg-pv-ring" rx={44 * k} ry={18 * k} strokeWidth={4 * k} />
        {SPLASH.map(([dx, dy], i) => (
          <g key={`s${i}`} className="cg-pv-drop" style={{ "--dx": `${dx * 70 * k}px`, "--dy": `${dy * 70 * k}px` } as CSSProperties}>
            <circle r={(7 + (i % 3) * 2.5) * k} fill="#ff3f86" />
          </g>
        ))}
      </g>

      {/* Carillon tinte : des ondes de chaque côté de la cloche */}
      {[-1, 1].map((side) =>
        [0, 1].map((n) => (
          <path
            key={`w${side}${n}`}
            className="cg-pv-ding"
            d={`M${bx + side * 95 * k} ${by - 40 * k}Q${bx + side * 125 * k} ${by} ${bx + side * 95 * k} ${by + 40 * k}`}
            strokeWidth={5 * k}
            style={{ animationDelay: `${n * 0.35}s`, transformOrigin: `${bx}px ${by}px` } as CSSProperties}
          />
        )),
      )}
    </svg>
  );
}

export function CourPreview() {
  return (
    <div className="cg-preview" aria-hidden="true">
      <div className="cg-preview-frame">
        <picture>
          <source media={TALL_FROM} srcSet={TALL.src} width={TALL.w} height={TALL.h} />
          <img src={WIDE.src} width={WIDE.w} height={WIDE.h} alt="" loading="lazy" decoding="async" />
        </picture>
        <Life p={WIDE} className="is-wide" />
        <Life p={TALL} className="is-tall" />
      </div>
      <span className="cg-preview-glow" />
      <span className="cg-preview-confetti" />
    </div>
  );
}
