// Les dessins des aliments, des plats et des postes de Toque !, en SVG écrit à la main : des formes franches cerclées
// d'un trait sombre (comme des autocollants), lisibles en tout petit et sur n'importe quel fond. Les mêmes dessins
// servent aux bons de commande, à l'aide, à la carte, et aux bulles qui montrent ce qu'il y a dans une marmite ou sur
// une assiette (la scène 3D les dessine sur une toile).

import { CHOP, FRY, PAN, POT, splitBaked, type Part } from "../../shared/games/toque/food.ts";

/** Le trait qui cerne chaque forme */
const INK = "#3a2416";
const S = `stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"`;

/** Un aliment, dans une boîte de 32 × 32 */
const RAW: Record<string, string> = {
  tomate: `<circle cx="16" cy="18" r="10.5" fill="#e3392b" ${S}/><ellipse cx="12" cy="14.5" rx="3" ry="2" fill="#ff9a8a" opacity=".8"/><path d="M10.5 8.5l5.5 3.2 5.5-3.2-1.8 5-3.7-1.8-3.7 1.8z" fill="#3f8a2e" ${S}/>`,
  laitue: `<path d="M16 6c6 0 11 4.5 11 10.5S22 28 16 28 5 22.5 5 16.5 10 6 16 6z" fill="#6cbf3c" ${S}/><path d="M9 17c3-5 11-5 14 0M10.5 22c3-3.5 8-3.5 11 0M16 9v17" stroke="#c6ea8a" stroke-width="1.6" fill="none"/>`,
  oignon: `<path d="M16 4c1.6 3.8 10.5 6.6 10.5 15a10.5 10.5 0 0 1-21 0C5.5 10.6 14.4 7.8 16 4z" fill="#d79b52" ${S}/><path d="M16 9v17M11.2 13.5c1.8 4 1.8 9 0 12.5M20.8 13.5c-1.8 4-1.8 9 0 12.5" stroke="#9a6430" stroke-width="1.1" fill="none"/><ellipse cx="12" cy="16" rx="1.6" ry="3" fill="#f2c88a" opacity=".7"/>`,
  champi: `<path d="M4.5 16.5a11.5 9.5 0 0 1 23 0z" fill="#d9c6a6" ${S}/><circle cx="11" cy="12.5" r="1.6" fill="#f4ecdc"/><circle cx="19" cy="11" r="1.3" fill="#f4ecdc"/><rect x="12" y="16.5" width="8" height="10" rx="3.2" fill="#f6f0e2" ${S}/>`,
  patate: `<path d="M5 17c0-6 5-9.5 11.5-9.5S28 11 27.5 17.5 21 26.5 15 26 5 23 5 17z" fill="#c4935a" ${S}/><circle cx="11" cy="15" r="1" fill="#8a6234"/><circle cx="19" cy="13" r="1" fill="#8a6234"/><circle cx="21" cy="20" r="1" fill="#8a6234"/><circle cx="13" cy="21" r="1" fill="#8a6234"/>`,
  fromage: `<path d="M4 23.5l23-12.5v12.5z" fill="#f5cd4c" ${S}/><path d="M4 23.5l23-12.5-6-2.5L4 20z" fill="#fde27a" ${S}/><circle cx="15" cy="19.5" r="1.9" fill="#d9a72a"/><circle cx="21.5" cy="18" r="1.4" fill="#d9a72a"/>`,
  jambon: `<ellipse cx="16" cy="17" rx="12" ry="9" fill="#f6e4d8" ${S}/><ellipse cx="16" cy="17" rx="9.3" ry="6.6" fill="#e7858a"/><path d="M10 15c3 2 9 2 12-1" stroke="#f6c2c4" stroke-width="1.4" fill="none"/>`,
  steak: `<path d="M5 17c0-5.5 5-9 11.5-9C23 8 28 11.5 27 17.5S21 26 15 25.5 5 22.5 5 17z" fill="#b8323a" ${S}/><path d="M9 15c4 2 10 1 14-2M10 20c4 1.5 9 1 12-1" stroke="#f2b8b8" stroke-width="1.5" fill="none"/>`,
  saucisse: `<rect x="3.5" y="12.5" width="25" height="10" rx="5" fill="#de8d8a" ${S}/><path d="M9 14.5v6M16 14.5v6M23 14.5v6" stroke="#c46a68" stroke-width="1.2"/>`,
  poisson: `<path d="M3.5 16c4-6.5 15-7 20.5 0-5.5 7-16.5 6.5-20.5 0z" fill="#9dbccc" ${S}/><path d="M23 16l6-5.5v11z" fill="#7f9db0" ${S}/><circle cx="9" cy="14.8" r="1.4" fill="${INK}"/><path d="M13 12c1.5 2.5 1.5 5.5 0 8" stroke="#6f8fa2" stroke-width="1.2" fill="none"/>`,
  pateCrepe: `<path d="M6 13.5h20l-2.8 12.5H8.8z" fill="#ecebe6" ${S}/><ellipse cx="16" cy="13.5" rx="10" ry="3.2" fill="#f2d48a" ${S}/><path d="M22 6l-6 7" stroke="#8a6a40" stroke-width="2" stroke-linecap="round"/>`,
  patePizza: `<path d="M5 19c0-5 5-8.5 11-8.5s11 3.5 11 8.5-5 7-11 7-11-2-11-7z" fill="#f3e3ba" ${S}/><path d="M10 17c2-1.5 4-1.5 6 0M15 21c2-1.2 4-1.2 6 0" stroke="#d9c08a" stroke-width="1.2" fill="none"/>`,
  pateTarte: `<path d="M5 19c0-5 5-8.5 11-8.5s11 3.5 11 8.5-5 7-11 7-11-2-11-7z" fill="#ecd09a" ${S}/><path d="M10 17c2-1.5 4-1.5 6 0M15 21c2-1.2 4-1.2 6 0" stroke="#c9a868" stroke-width="1.2" fill="none"/>`,
  pain: `<rect x="2.5" y="11.5" width="27" height="10" rx="5" fill="#d79c4c" ${S}/><path d="M9 13l2.5 6.5M15 13l2.5 6.5M21 13l2.5 6.5" stroke="#f4d698" stroke-width="1.7" stroke-linecap="round"/>`,
  painMie: `<path d="M6 26V14c-2-1-2-6 3-6.5 3-.5 4.5 1 7 1s4-1.5 7-1c5 .5 5 5.5 3 6.5v12z" fill="#e8b46a" ${S}/><path d="M8.5 24V14.5c-1.4-1 -1-4 2-4.2 2.5-.2 3.8 1 5.5 1s3-1.2 5.5-1c3 .2 3.4 3.2 2 4.2V24z" fill="#fbf1d8"/>`,
  sucre: `<rect x="6" y="15" width="9" height="9" rx="1" fill="#fbfbf7" ${S}/><rect x="17" y="15" width="9" height="9" rx="1" fill="#fbfbf7" ${S}/><rect x="11.5" y="5.5" width="9" height="9" rx="1" fill="#ffffff" ${S}/>`,
  moules: `<path d="M4 18.5c2-6 9-8 13-5-1 5-9 8-13 5z" fill="#2b2735" ${S}/><path d="M15 13.5c4-3 11-1 13 5-4 3-12 0-13-5z" fill="#3a3448" ${S}/><path d="M7 17c2-2 5-3 8-2.5M18 15c3-.5 6 .5 8 2.5" stroke="#8a86a8" stroke-width="1.1" fill="none"/>`,
  pomme: `<path d="M16 10c3-2.5 10-2 10 6.5S21 28 16 26.5C11 28 6 25 6 16.5S13 7.5 16 10z" fill="#d23d30" ${S}/><path d="M16 10.5V6" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/><path d="M17 8c2.5-3 6.5-2 6.5-2-1.5 2.6-4.2 3.5-6.5 2z" fill="#4f9a34" ${S}/><ellipse cx="11.5" cy="15" rx="2" ry="3" fill="#ff8a7a" opacity=".65"/>`,
  // Ce qui sort de la poêle et de la friteuse
  steak_k: `<path d="M5 17c0-5.5 5-9 11.5-9C23 8 28 11.5 27 17.5S21 26 15 25.5 5 22.5 5 17z" fill="#7a4026" ${S}/><path d="M9 12l9 10M14 10l9 10M8 17l7 8" stroke="#3e1d10" stroke-width="2" stroke-linecap="round"/>`,
  saucisse_k: `<rect x="3.5" y="12.5" width="25" height="10" rx="5" fill="#a8582e" ${S}/><path d="M9 14l2 7M15 14l2 7M21 14l2 7" stroke="#6a3014" stroke-width="1.8" stroke-linecap="round"/>`,
  crepe: `<path d="M4 23a12 12 0 0 1 24 0z" fill="#e3a24c" ${S}/><path d="M7.5 22.5a8.5 8 0 0 1 17 0" stroke="#c07a2c" stroke-width="1.2" fill="none"/><circle cx="12" cy="18" r="1.2" fill="#a8641e"/><circle cx="19.5" cy="15.5" r="1.2" fill="#a8641e"/>`,
  frites: `<path d="M7.5 14h17l-2.5 14H10z" fill="#d8402e" ${S}/>${[10, 13.2, 16.4, 19.6, 22.6].map((x, i) => `<rect x="${x - 1.4}" y="${5 + (i % 2) * 2.5}" width="2.8" height="11" rx=".6" fill="#f7cb5c" ${S}/>`).join("")}<path d="M11 18h10" stroke="#ffffff" stroke-width="1.4" opacity=".7"/>`,
  poisson_f: `<path d="M3.5 16c4-6.5 15-7 20.5 0-5.5 7-16.5 6.5-20.5 0z" fill="#e2a64a" ${S}/><path d="M23 16l6-5.5v11z" fill="#c8862e" ${S}/><path d="M8 14l2 4M12 12.5l2 6M16 12.5l2 6" stroke="#b87a28" stroke-width="1.3" stroke-linecap="round"/>`,
  charbon: `<path d="M6 20c0-6 5-10 10-10s10 4 10 10-5 6-10 6-10 0-10-6z" fill="#1c1814" ${S}/><path d="M10 17l3 2 3-3 3 3 3-2" stroke="#4a4038" stroke-width="1.3" fill="none"/>`,
};

/** Les traits du couteau sur un aliment coupé */
const CUT_LINES = `<path d="M11.5 6l-3 22M18 5.5l-3 22.5M24 8.5l-2.5 17" stroke="#fffaf0" stroke-width="1.9" stroke-linecap="round"/>`;

/** Les couleurs des plats de la marmite */
export const SOUP_COLORS: Record<string, string> = {
  soupe_tomate: "#d8452e",
  soupe_oignon: "#a8692e",
  soupe_champi: "#d8c7a6",
  puree: "#f2dc9a",
  fondue: "#f2c94a",
  moules_k: "#e8a24a",
};

/** Un bol de ce qui a mijoté (les moules : leur cocotte, coquilles dehors) */
function soupSvg(part: string): string {
  const c = SOUP_COLORS[part] ?? "#c9a678";
  const bowl = `<path d="M3.5 14.5h25a12.5 11 0 0 1-25 0z" fill="#f6f2ea" ${S}/><ellipse cx="16" cy="14.5" rx="12.5" ry="3.6" fill="${c}" ${S}/>`;
  if (part === "moules_k")
    return `${bowl}<path d="M9 13.5c1.5-3 5-3.5 6.5-1.5-1 2.5-4.5 3.5-6.5 1.5zM16.5 12c2-2.5 5.5-2 6.5.5-1.5 2-5 2-6.5-.5z" fill="#2b2735" ${S}/>`;
  if (part === "soupe_oignon")
    return `${bowl}<path d="M9 14c2-1 4-1 6 0M17 15c2-1 4-1 6 0" stroke="#e8c48a" stroke-width="1.2" fill="none"/>`;
  if (part === "fondue") return `${bowl}<circle cx="12" cy="14" r="1.4" fill="#fff2b0"/><circle cx="19" cy="15" r="1.2" fill="#fff2b0"/>`;
  return `${bowl}<ellipse cx="12" cy="13.8" rx="2.5" ry=".8" fill="#ffffff" opacity=".45"/>`;
}

/** Un fond cuit, garni (la pizza, le croque, la tarte) */
function bakedSvg(base: string, toppings: readonly string[], raw = false): string {
  if (base === "croque") {
    const bread = raw ? "#f6ecd2" : "#dc9e4c";
    let s = `<path d="M5 22l3-9h16l3 9z" fill="${bread}" ${S}/>`;
    if (toppings.includes("jambon_c")) s += `<path d="M6.5 20l2.2-6h14.6l2.2 6z" fill="#ec959a"/>`;
    if (toppings.includes("fromage_c")) s += `<path d="M7 18.5l2-5.2h14l2 5.2z" fill="${raw ? "#f8e39a" : "#f3c24a"}" opacity=".95"/>`;
    if (toppings.length >= 2) s += `<path d="M5.5 16l2.5-6.5h16L26.5 16z" fill="${bread}" ${S}/>`;
    return s;
  }
  if (base === "tarte") {
    let s = `<ellipse cx="16" cy="18" rx="12.5" ry="8.5" fill="${raw ? "#ecd09a" : "#d6913e"}" ${S}/><ellipse cx="16" cy="17.5" rx="9.5" ry="6" fill="${raw ? "#f6e6c0" : "#f0c070"}"/>`;
    if (toppings.includes("pomme_c"))
      s += [0, 1, 2, 3, 4, 5]
        .map((i) => {
          const a = (i / 6) * Math.PI * 2;
          return `<ellipse cx="${(16 + Math.cos(a) * 5.4).toFixed(1)}" cy="${(17.5 + Math.sin(a) * 3.4).toFixed(1)}" rx="3.4" ry="1.5" fill="${raw ? "#f6ebc8" : "#e8b050"}" stroke="#b07a30" stroke-width=".7" transform="rotate(${((a * 180) / Math.PI).toFixed(0)} ${(16 + Math.cos(a) * 5.4).toFixed(1)} ${(17.5 + Math.sin(a) * 3.4).toFixed(1)})"/>`;
        })
        .join("");
    if (toppings.includes("sucre")) s += `<circle cx="16" cy="17.5" r="2.4" fill="${raw ? "#ffffff" : "#c8782a"}" ${S}/>`;
    return s;
  }
  // La pizza
  let s = `<ellipse cx="16" cy="18" rx="13" ry="9" fill="${raw ? "#f3e3ba" : "#dd9e50"}" ${S}/>`;
  if (toppings.includes("tomate_c")) s += `<ellipse cx="16" cy="17.8" rx="10.2" ry="6.6" fill="#cf3a2c"/>`;
  if (toppings.includes("fromage_c"))
    s += `<path d="M9 17c1.5-2.5 4-2.5 5 0 1.5-2.5 4-2.5 5 0 1.5-2 3.5-1.5 4 .5-1.5 2.5-4 3-5.5 1-1.5 2.5-4 2.5-5 0-2 2.5-4 2-3.5-1.5z" fill="${raw ? "#fbf0c8" : "#f8da6a"}"/>`;
  if (toppings.includes("champi_c"))
    s += `<path d="M11 21a2.4 2 0 0 1 4.8 0zM18 14.5a2.4 2 0 0 1 4.8 0zM19.5 21.5a2.2 1.8 0 0 1 4.4 0z" fill="#eadfc8" stroke="#8a7458" stroke-width=".7"/>`;
  if (toppings.includes("jambon_c"))
    s += `<rect x="9" y="15.5" width="5" height="2.6" rx=".8" fill="#ec959a"/><rect x="18" y="19" width="5" height="2.6" rx=".8" fill="#ec959a"/>`;
  return s;
}

export type Tool = "couteau" | "rouleau" | "poele" | "marmite" | "friteuse" | "four";

/** Les postes, dessinés blanc sur leur pastille de couleur (32 × 32) */
const TOOL_ART: Record<Tool, { bg: string; art: string }> = {
  couteau: {
    bg: "#b9824a",
    art: `<path d="M5.5 21.5L22 5c2.2-1.6 4.6-.4 4.6-.4s.6 2.8-1.6 4.6L11.5 24z" fill="#ffffff" stroke="#3a2416" stroke-width="1.3" stroke-linejoin="round"/><path d="M11.5 24l-3 3a2.2 2.2 0 0 1-3.1-3.1l3-3z" fill="#3a2416"/>`,
  },
  rouleau: {
    bg: "#8a6236",
    art: `<rect x="9" y="12" width="14" height="8" rx="3" fill="#f4e2c4" transform="rotate(-30 16 16)"/><path d="M5.5 23.5l4-2.3M22.5 10.8l4-2.3" stroke="#f4e2c4" stroke-width="2.6" stroke-linecap="round"/>`,
  },
  poele: {
    bg: "#2f3238",
    art: `<ellipse cx="13" cy="17" rx="8.5" ry="6.5" fill="#f4f6f8"/><ellipse cx="13" cy="16.5" rx="6" ry="4.2" fill="#6a7078"/><path d="M21 15.5l7-2.5" stroke="#f4f6f8" stroke-width="3" stroke-linecap="round"/>`,
  },
  marmite: {
    bg: "#3f6f9a",
    art: `<path d="M7.5 12h17v9.5a3.5 3.5 0 0 1-3.5 3.5H11a3.5 3.5 0 0 1-3.5-3.5z" fill="#f4f6f8"/><rect x="6" y="10" width="20" height="3" rx="1.5" fill="#f4f6f8"/><path d="M4 14.5h3.5M24.5 14.5H28" stroke="#f4f6f8" stroke-width="2.4" stroke-linecap="round"/><path d="M12 8c0-2 2-2 2-4M18 8c0-2 2-2 2-4" stroke="#cfe2f2" stroke-width="1.4" fill="none" stroke-linecap="round"/>`,
  },
  friteuse: {
    bg: "#c27a14",
    art: `<rect x="6" y="11" width="16" height="12" rx="2" fill="none" stroke="#fff6e0" stroke-width="2.2"/><path d="M8 15h12M8 19h12M11 11v12M15 11v12M19 11v12" stroke="#fff6e0" stroke-width="1.1"/><path d="M22 13l5-4" stroke="#fff6e0" stroke-width="2.6" stroke-linecap="round"/>`,
  },
  four: {
    bg: "#b4482c",
    art: `<path d="M5 24a11 11 0 0 1 22 0z" fill="#fff2e4"/><path d="M10 24a6 6 0 0 1 12 0z" fill="#ff9a3a"/><path d="M13.5 24c0-2 1.5-2.5 1.5-4.5 1.5 1 3 2.5 3 4.5" fill="#ffe08a"/><rect x="20" y="6" width="4" height="7" fill="#fff2e4"/>`,
  },
};

/** L'aliment cru d'où vient ce morceau d'assiette, et ce qu'on lui a fait sur la planche */
export function sourceOf(part: string): { raw: string; prep: Tool | null } {
  for (const [k, v] of Object.entries(CHOP)) if (!v!.base && v!.to === part) return { raw: k, prep: "couteau" };
  for (const [k, v] of Object.entries(CHOP)) if (v!.base && v!.to === part) return { raw: k, prep: "rouleau" };
  return { raw: part, prep: null };
}

/** Le poste où cuit ce morceau d'assiette (un plat de marmite, ce qui sort de la poêle, de la friteuse, du four) */
export function cookOf(part: Part): Tool | null {
  if (splitBaked(part)) return "four";
  if (Object.values(POT).includes(part as never)) return "marmite";
  if (Object.values(FRY).some((v) => v!.to === part)) return "friteuse";
  if (Object.values(PAN).some((v) => v!.to === part)) return "poele";
  return null;
}

/** Le dessin d'un morceau tel qu'il est : cru, coupé (le cru et son couteau en coin), cuit, mijoté, enfourné */
export function partArt(part: string): string {
  const baked = splitBaked(part);
  if (baked) return bakedSvg(baked.base, baked.toppings);
  if (SOUP_COLORS[part]) return soupSvg(part);
  if (RAW[part]) return RAW[part]!;
  const src = sourceOf(part);
  // Coupé : le dessin entier, tranché de traits clairs (sur l'assiette blanche, on dirait des tranches)
  if (src.prep && RAW[src.raw]) return RAW[src.raw]! + CUT_LINES;
  return RAW[part] ?? `<circle cx="16" cy="17" r="9" fill="#bbb" ${S}/>`;
}

/** Un fond garni, encore cru (dans la bulle au-dessus de lui) */
export function rawBakedArt(base: string, toppings: readonly string[]): string {
  return bakedSvg(base, toppings, true);
}

/** L'aliment cru seul (une caisse, un ingrédient de recette) */
export function rawArt(raw: string): string {
  return RAW[raw] ?? `<circle cx="16" cy="17" r="9" fill="#bbb" ${S}/>`;
}

/** Une pastille de poste, posée à (x, y) dans la boîte de 32, de taille `size` */
export function toolBadge(tool: Tool, x: number, y: number, size: number): string {
  const t = TOOL_ART[tool];
  const k = size / 32;
  return `<g transform="translate(${x} ${y}) scale(${k})"><circle cx="16" cy="16" r="15" fill="${t.bg}" stroke="#ffffff" stroke-width="2.6"/>${t.art}</g>`;
}

/** Une pastille de poste seule (32 × 32) */
export function toolArt(tool: Tool): string {
  return toolBadge(tool, 0, 0, 32);
}

/** Les noms des postes, pour qui lit l'écran */
export const TOOL_NAMES: Record<Tool, string> = {
  couteau: "à couper sur la planche",
  rouleau: "à étaler sur la planche",
  poele: "à la poêle",
  marmite: "à la marmite",
  friteuse: "à la friteuse",
  four: "au four",
};

/** Une image SVG complète, prête pour une balise <img> ou une toile */
export function svgDoc(inner: string, w = 32, h = 32): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 4}" height="${h * 4}">${inner}</svg>`;
}
