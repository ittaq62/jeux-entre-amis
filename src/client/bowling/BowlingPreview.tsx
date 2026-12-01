// L'illustration du bowling sur l'accueil : une image du jeu lui-même (la salle du quartier, page de travail
// apercu-bowling.html), au moment d'un strike : au bout de la piste, les quilles volent (la vraie physique du jeu,
// un tiers de seconde après le choc), au-dessus les écrans des pistes, et devant, le joueur s'est retourné vers ses
// amis, les bras en V, des étoiles plein les yeux. Deux cadrages : large pour les tablettes et les téléphones, haut pour
// l'ordinateur (le navigateur ne charge que le sien).
//
// Par-dessus, en SVG au repère de chaque image (calé comme object-fit: cover), ce qui vit : le joueur, découpé à part,
// se trémousse de joie ; le strike éclate, son onde s'élargit, des étincelles partent ; des confettis tombent ; et la
// caméra s'approche lentement (bowlingPreview.css). Le fond est rendu sans le joueur : sa découpe se charge avec lui, à
// l'approche de l'écran (sur la même distance que l'image paresseuse, ou plus tôt).

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import "./bowlingPreview.css";

interface Poster {
  src: string;
  /** Le joueur découpé, et sa place sur l'image (x, y, largeur, hauteur) */
  who: string;
  body: [number, number, number, number];
  w: number;
  h: number;
  /** Le cœur du strike (la boule dans les quilles), et un mètre au bout de la piste, en pixels de l'image */
  strike: [number, number];
  unit: number;
}

const WIDE: Poster = {
  src: "/bowling-affiche-large.webp",
  who: "/bowling-joueur-large.webp",
  body: [125, 335, 437, 465],
  w: 1600,
  h: 800,
  strike: [810, 455],
  unit: 118,
};
const TALL: Poster = {
  src: "/bowling-affiche-haute.webp",
  who: "/bowling-joueur-haute.webp",
  body: [32, 501, 457, 574],
  w: 1000,
  h: 1075,
  strike: [512, 538],
  unit: 118,
};
/** À partir de cette largeur, la fiche a deux colonnes et le décor est haut (app.css) */
const TALL_FROM = "(min-width: 821px)";

function subscribe(onChange: () => void) {
  const q = matchMedia(TALL_FROM);
  q.addEventListener("change", onChange);
  return () => q.removeEventListener("change", onChange);
}

/** Une étoile à `n` branches */
function star(outer: number, inner: number, n: number, turn = 0): string {
  return (
    Array.from({ length: n * 2 }, (_, i) => {
      const a = turn + (i / (n * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? outer : inner;
      return `${i === 0 ? "M" : "L"}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
    }).join("") + "Z"
  );
}

const CONFETTI_COLORS = ["#ff4fa3", "#37e0d0", "#ffd34d", "#fff4dc", "#8a7bff", "#ff8a3a"];

function Life({ p, near }: { p: Poster; near: boolean }) {
  const [sx, sy] = p.strike;
  const u = p.unit;
  const [bx, by, bw, bh] = p.body;
  // Les étincelles du strike : dix traits qui partent en éventail, surtout vers le haut et les côtés
  const sparks = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI * (0.05 + (i / 9) * 0.9);
    const r0 = u * 0.45;
    const len = u * (0.35 + (i % 3) * 0.12);
    return {
      x1: Math.cos(a) * r0,
      y1: Math.sin(a) * r0,
      x2: Math.cos(a) * (r0 + len),
      y2: Math.sin(a) * (r0 + len),
      dx: Math.cos(a) * u * 0.9,
      dy: Math.sin(a) * u * 0.9,
    };
  });
  // Les confettis : répartis sur toute la largeur, plus serrés autour du joueur
  const confetti = Array.from({ length: 18 }, (_, i) => {
    const close = i % 3 !== 2;
    const x = close ? bx + (((i * 97) % 100) / 100) * bw * 1.2 - bw * 0.1 : (((i * 211) % 100) / 100) * p.w;
    return {
      x,
      size: u * (0.07 + (i % 4) * 0.015),
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
      round: i % 5 === 0,
      dur: 4.2 + ((i * 37) % 30) / 10,
      delay: -((i * 53) % 70) / 10,
      fall: p.h + u * 1.2,
      sway: (i % 2 === 0 ? 1 : -1) * u * (0.15 + (i % 3) * 0.08),
    };
  });
  return (
    <svg className="bw-pv-life" viewBox={`0 0 ${p.w} ${p.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="bw-pv-glow">
          <stop offset="0" stopColor="#fffbe6" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#ffd86a" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ff9a3a" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* Le strike, au bout de la piste */}
      <g transform={`translate(${sx} ${sy})`}>
        <circle className="bw-pv-glow" r={u * 1.5} fill="url(#bw-pv-glow)" />
        <circle className="bw-pv-wave" r={u * 0.7} strokeWidth={u * 0.05} />
        {sparks.map((s, i) => (
          <line
            key={i}
            className="bw-pv-spark"
            x1={s.x1}
            y1={s.y1}
            x2={s.x2}
            y2={s.y2}
            strokeWidth={u * 0.045}
            style={{ "--dx": `${s.dx}px`, "--dy": `${s.dy}px` } as CSSProperties}
          />
        ))}
        <g className="bw-pv-burst">
          <path d={star(u * 0.62, u * 0.26, 10, -0.2)} className="bw-pv-star-out" strokeWidth={u * 0.04} />
          <path d={star(u * 0.36, u * 0.16, 10, 0)} className="bw-pv-star-in" />
        </g>
      </g>
      {/* Le joueur, qui se trémousse de joie */}
      {near && <image className="bw-pv-who" href={p.who} x={bx} y={by} width={bw} height={bh} />}
      {/* Les confettis */}
      {confetti.map((c, i) => (
        <g key={i} transform={`translate(${c.x.toFixed(1)} ${-u})`}>
          <g
            className="bw-pv-confetto"
            style={
              {
                "--fall": `${c.fall}px`,
                "--sway": `${c.sway}px`,
                animationDuration: `${c.dur}s`,
                animationDelay: `${c.delay}s`,
              } as CSSProperties
            }
          >
            {c.round ? (
              <circle r={c.size * 0.55} fill={c.color} />
            ) : (
              <rect x={-c.size / 2} y={-c.size * 0.3} width={c.size} height={c.size * 0.6} rx={c.size * 0.1} fill={c.color} />
            )}
          </g>
        </g>
      ))}
    </svg>
  );
}

export function BowlingPreview() {
  const tall = useSyncExternalStore(subscribe, () => matchMedia(TALL_FROM).matches);
  const box = useRef<HTMLDivElement>(null);
  // La découpe du joueur se charge à l'approche de l'écran, au plus tard avec l'image du fond (loading="lazy" la charge à
  // un peu plus de 1 000 px de l'écran)
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setNear(true), { rootMargin: "2000px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  const p = tall ? TALL : WIDE;
  return (
    <div className="bw-preview" ref={box}>
      <div className="bw-preview-frame">
        <picture>
          <source media={TALL_FROM} srcSet={TALL.src} width={TALL.w} height={TALL.h} />
          <img src={WIDE.src} width={WIDE.w} height={WIDE.h} alt="" loading="lazy" decoding="async" />
        </picture>
        <Life p={p} near={near} />
      </div>
    </div>
  );
}
