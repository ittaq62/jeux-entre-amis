// L'illustration du billard sur l'accueil : une image du jeu lui-même, mise en scène avec son moteur et ses personnages
// (la page de travail /dev/billard) : au club anglais, sous la lampe aux abat-jour verts, le joueur penché sur sa queue va
// casser le triangle ; un autre attend, sa queue à la main. Deux cadrages : large pour la bande des tablettes et des
// téléphones, haut pour l'ordinateur (le navigateur ne charge que le sien, et seulement près de l'écran). La 3D ne se
// charge qu'à table.
//
// Par-dessus, en SVG au repère de chaque image (calé comme object-fit: cover), ce qui vit : le choc de la queue sur la
// blanche qui éclate, son onde, la trace de la blanche qui file vers le triangle, un reflet qui court sur le triangle, la
// poussière qui danse dans la lumière de la lampe ; et la caméra s'approche lentement du coup (billardPreview.css).

import "./billardPreview.css";

interface Poster {
  src: string;
  w: number;
  h: number;
  /** La blanche (le choc), la bille de tête du triangle, la lampe (d'où tombe la lumière), en pixels de l'image */
  cue: [number, number];
  rack: [number, number];
  lamp: [number, number];
  /** Le diamètre d'une bille, en pixels de l'image, près de la blanche */
  ball: number;
}

const WIDE: Poster = { src: "/billard-affiche-large.webp", w: 1600, h: 800, cue: [803, 457], rack: [1080, 612], lamp: [805, 40], ball: 22 };
const TALL: Poster = {
  src: "/billard-affiche-haute.webp",
  w: 1000,
  h: 1075,
  cue: [487, 541],
  rack: [735, 905],
  lamp: [470, -60],
  ball: 26,
};
/** À partir de cette largeur, la fiche a deux colonnes et le décor est haut (app.css) */
const TALL_FROM = "(min-width: 821px)";

/** Une étoile à `n` branches */
function star(r: number, inner: number, n: number, turn = 0): string {
  return (
    Array.from({ length: n * 2 }, (_, i) => {
      const a = turn + (i / (n * 2)) * Math.PI * 2;
      const k = i % 2 === 0 ? r : inner;
      return `${i === 0 ? "M" : "L"}${(Math.cos(a) * k).toFixed(1)} ${(Math.sin(a) * k).toFixed(1)}`;
    }).join("") + "Z"
  );
}

/** Des grains de poussière dans le cône de lumière, placés une fois pour toutes (pas de hasard au rendu) */
const MOTES = Array.from({ length: 14 }, (_, i) => {
  const u = ((i * 0.618034) % 1) - 0.5;
  const v = ((i * 0.381966 + 0.13) % 1) * 0.85 + 0.1;
  return { u, v, r: 1.2 + ((i * 7) % 5) * 0.45, delay: -((i * 1.7) % 9), dur: 7 + ((i * 3) % 5) };
});

function Life({ p, className }: { p: Poster; className: string }) {
  const [cx, cy] = p.cue;
  const [rx, ry] = p.rack;
  const [lx, ly] = p.lamp;
  const b = p.ball;
  // La trace de la blanche vers le triangle : quelques traits, de part et d'autre de la ligne
  const dx = rx - cx;
  const dy = ry - cy;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const streaks = [-0.55, 0, 0.55].map((side, i) => ({
    x1: cx + ux * b * 1.4 - uy * side * b,
    y1: cy + uy * b * 1.4 + ux * side * b,
    x2: cx + ux * (len - b * 1.6) - uy * side * b * 1.6,
    y2: cy + uy * (len - b * 1.6) + ux * side * b * 1.6,
    d: -i * 0.23,
  }));
  // Le cône de lumière sous la lampe, jusqu'au tapis
  const coneTop = Math.max(0, ly);
  const coneBottom = Math.max(cy, ry) + b * 2;
  const spread = (coneBottom - coneTop) * 0.55;
  return (
    <svg className={`bl-pv-life ${className}`} viewBox={`0 0 ${p.w} ${p.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id={`bl-pv-glow-${className}`}>
          <stop offset="0" stopColor="#fffdf2" stopOpacity="0.95" />
          <stop offset="0.4" stopColor="#ffe9a8" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ffd070" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`bl-pv-lamp-${className}`} cx="0.5" cy="0" r="1">
          <stop offset="0" stopColor="#ffe2a8" stopOpacity="0.32" />
          <stop offset="0.55" stopColor="#ffd890" stopOpacity="0.1" />
          <stop offset="1" stopColor="#ffd890" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* La lumière de la lampe, qui respire */}
      <ellipse className="bl-pv-lamp" cx={lx} cy={coneTop} rx={spread} ry={coneBottom - coneTop} fill={`url(#bl-pv-lamp-${className})`} />
      {/* La poussière qui danse dans la lumière */}
      {MOTES.map((m, i) => {
        const y = coneTop + (coneBottom - coneTop) * m.v * 0.8;
        const x = lx + m.u * spread * (0.35 + m.v * 0.9);
        return (
          <circle
            key={i}
            className="bl-pv-mote"
            cx={x}
            cy={y}
            r={m.r * (p.w / 1600) * 1.6}
            style={{ animationDelay: `${m.delay}s`, animationDuration: `${m.dur}s` }}
          />
        );
      })}
      {/* La trace de la blanche vers le triangle */}
      {streaks.map((s, i) => (
        <line
          key={i}
          className="bl-pv-streak"
          x1={s.x1}
          y1={s.y1}
          x2={s.x2}
          y2={s.y2}
          strokeWidth={b * 0.14}
          style={{ animationDelay: `${s.d}s` }}
        />
      ))}
      {/* Un reflet qui court sur le triangle */}
      <circle className="bl-pv-glint" cx={rx + b * 0.1} cy={ry - b * 0.35} r={b * 0.9} fill={`url(#bl-pv-glow-${className})`} />
      {/* Le choc de la queue sur la blanche : l'éclat, son onde */}
      <g transform={`translate(${cx} ${cy})`}>
        <circle className="bl-pv-wave" r={b * 1.4} strokeWidth={b * 0.12} />
        <g className="bl-pv-burst">
          <circle r={b * 1.9} fill={`url(#bl-pv-glow-${className})`} />
          <path d={star(b * 1.25, b * 0.45, 8, -0.2)} className="bl-pv-star" />
        </g>
      </g>
    </svg>
  );
}

export function BillardPreview() {
  return (
    <div className="bl-preview" aria-hidden="true">
      <div className="bl-preview-frame">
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
