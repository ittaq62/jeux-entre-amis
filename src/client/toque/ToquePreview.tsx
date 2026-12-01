// L'illustration de Toque ! sur l'accueil : une image du jeu lui-même (le bistrot de Mémé en plein service : une soupe
// à l'oignon qui mijote, une tomate sur l'îlot, un chef qui file au passe avec sa salade, sur le tapis à chevrons), en
// deux cadrages : large pour les tablettes et les téléphones, haut pour l'ordinateur (le navigateur ne charge que le
// sien). La 3D ne se charge qu'à table.
//
// Par-dessus, en SVG au repère de chaque image (calé comme object-fit: cover), ce qui vit : la vapeur et les bulles de
// la marmite, les chevrons du tapis qui s'allument l'un après l'autre vers le passe, et un bon de commande (le même
// dessin qu'en jeu) qui tombe sur sa pince, se fait tamponner « Servi » et s'envole, pendant que les points montent au
// passe. La caméra s'approche lentement (toquePreview.css).

import { partArt, rawArt, toolBadge } from "./foodArt.ts";
import "./toquePreview.css";

interface Poster {
  src: string;
  w: number;
  h: number;
  /** La marmite qui mijote, l'autre sur le feu */
  pot: [number, number];
  pot2: [number, number];
  /** Les deux tapis devant le passe */
  mats: [number, number][];
  /** Où pend le bon de commande */
  ticket: [number, number];
  /** Une case de cuisine, en pixels de l'image */
  unit: number;
}

const WIDE: Poster = {
  src: "/toque-affiche-large.webp",
  w: 1600,
  h: 800,
  pot: [1026, 329],
  pot2: [852, 329],
  mats: [
    [1430, 547],
    [1521, 666],
  ],
  ticket: [720, 196],
  unit: 263,
};
const TALL: Poster = {
  src: "/toque-affiche-haute.webp",
  w: 1000,
  h: 1075,
  pot: [570, 362],
  pot2: [396, 362],
  mats: [
    [944, 585],
    [984, 706],
  ],
  ticket: [330, 230],
  unit: 223,
};
/** À partir de cette largeur, la fiche a deux colonnes et le décor est haut (app.css) */
const TALL_FROM = "(min-width: 821px)";

/** Le bon de commande : une soupe à l'oignon, trois oignons coupés à la marmite */
function TicketArt({ x, y, s }: { x: number; y: number; s: number }) {
  const ing = rawArt("oignon") + toolBadge("couteau", 15, 15, 17);
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="tq-pv-ticket">
        <rect x="-62" y="0" width="124" height="104" rx="7" fill="#fbf5e6" stroke="rgba(0,0,0,0.25)" />
        <rect x="-15" y="-6" width="30" height="10" rx="3" fill="#a8adb5" />
        <ellipse cx="-36" cy="30" rx="20" ry="14" fill="#fbfaf6" stroke="#3a2416" strokeWidth="1.5" />
        <g transform="translate(-48 16) scale(0.75)" dangerouslySetInnerHTML={{ __html: partArt("soupe_oignon") }} />
        <text x="-10" y="27" fontSize="12.5" fontWeight="800" fill="#2a1e14" fontFamily="var(--font-text), sans-serif">
          Soupe à
        </text>
        <text x="-10" y="42" fontSize="12.5" fontWeight="800" fill="#2a1e14" fontFamily="var(--font-text), sans-serif">
          l'oignon
        </text>
        <rect x="-44" y="54" width="88" height="28" rx="9" fill="rgba(42,30,20,0.08)" />
        <g transform="translate(-42 56) scale(0.75)" dangerouslySetInnerHTML={{ __html: ing }} />
        <rect x="-16" y="60" width="22" height="15" rx="7.5" fill="#2a1e14" />
        <text x="-5" y="72" fontSize="11" fontWeight="900" fill="#fff" textAnchor="middle" fontFamily="var(--font-text), sans-serif">
          ×3
        </text>
        <path d="M10 62l5 6-5 6" fill="none" stroke="rgba(42,30,20,0.6)" strokeWidth="2.4" strokeLinecap="round" />
        <g transform="translate(19 56) scale(0.75)" dangerouslySetInnerHTML={{ __html: toolBadge("marmite", 0, 0, 32) }} />
        <rect x="-54" y="90" width="108" height="6" rx="3" fill="rgba(42,30,20,0.14)" />
        <rect className="tq-pv-time" x="-54" y="90" width="108" height="6" rx="3" fill="#5ac85a" />
        <g transform="translate(0 46) rotate(-12)">
          <g className="tq-pv-stamp">
            <rect x="-40" y="-15" width="80" height="30" rx="6" fill="rgba(236,250,236,0.94)" stroke="#2f8a46" strokeWidth="3" />
            <text y="7" fontSize="19" fill="#2f8a46" textAnchor="middle" fontFamily="var(--font-title), serif">
              SERVI
            </text>
          </g>
        </g>
      </g>
    </g>
  );
}

function Life({ p, className }: { p: Poster; className: string }) {
  const u = p.unit;
  const [px, py] = p.pot;
  return (
    <svg className={`tq-pv-life ${className}`} viewBox={`0 0 ${p.w} ${p.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id={`tq-pv-steam-${className}`}>
          <stop offset="0" stopColor="#fffaf0" stopOpacity="0.75" />
          <stop offset="1" stopColor="#fffaf0" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`tq-pv-gold-${className}`}>
          <stop offset="0" stopColor="#ffe08a" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffb040" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* La vapeur de la marmite qui mijote (trois volutes décalées), un souffle sur l'autre */}
      {[0, 1, 2].map((i) => (
        <circle
          key={i}
          className="tq-pv-puff"
          cx={px + (i - 1) * u * 0.08}
          cy={py - u * 0.12}
          r={u * 0.14}
          fill={`url(#tq-pv-steam-${className})`}
          style={{ animationDelay: `${-i * 1.1}s` }}
        />
      ))}
      <circle
        className="tq-pv-puff is-soft"
        cx={p.pot2[0]}
        cy={p.pot2[1] - u * 0.1}
        r={u * 0.11}
        fill={`url(#tq-pv-steam-${className})`}
        style={{ animationDelay: "-2s" }}
      />
      {/* Les bulles qui crèvent à la surface */}
      {[
        [-0.06, 0.02],
        [0.05, -0.01],
        [0.0, 0.035],
      ].map(([dx, dy], i) => (
        <circle
          key={i}
          className="tq-pv-bubble"
          cx={px + dx! * u}
          cy={py + dy! * u + u * 0.02}
          r={u * 0.018}
          style={{ animationDelay: `${-i * 0.45}s` }}
        />
      ))}
      {/* Les chevrons du passe s'allument l'un après l'autre */}
      {p.mats.map(([mx, my], i) => (
        <ellipse
          key={i}
          className="tq-pv-mat"
          cx={mx}
          cy={my}
          rx={u * 0.42}
          ry={u * 0.24}
          fill={`url(#tq-pv-gold-${className})`}
          style={{ animationDelay: `${i * 0.35}s` }}
        />
      ))}
      {/* Les points du plat servi, au passe */}
      <text className="tq-pv-points" x={p.mats[0]![0]} y={p.mats[0]![1] - u * 0.75} fontSize={u * 0.2} textAnchor="middle">
        +40
      </text>
      <TicketArt x={p.ticket[0]} y={p.ticket[1]} s={u / 118} />
    </svg>
  );
}

export function ToquePreview() {
  return (
    <div className="tq-preview" aria-hidden="true">
      <div className="tq-preview-frame">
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
