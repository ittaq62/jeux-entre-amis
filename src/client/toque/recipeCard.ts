// La recette d'un plat, étape par étape, telle que la montrent le bon de commande et l'aide : chaque ingrédient cru,
// combien il en faut, ce qu'on lui fait sur la planche, puis le poste où il cuit. Tout se déduit des tables du jeu
// (food.ts) : un plat ajouté là s'explique tout seul ici.

import { FRY, PAN, POT, POT_FULL, RECIPES, splitBaked, type Part, type RecipeId } from "../../shared/games/toque/food.ts";
import { cookOf, sourceOf, type Tool } from "./foodArt.ts";

/** Un ingrédient de la recette : l'aliment cru, combien, et ce qu'on lui fait à la planche */
export interface CardItem {
  raw: string;
  n: number;
  prep: Tool | null;
}

/** Une étape : des ingrédients qui cuisent ensemble au même poste (ou qui vont tels quels sur l'assiette) */
export interface CardStep {
  items: CardItem[];
  cook: Tool | null;
}

/** Le fond d'un plat au four : la pâte qu'on étale, ou le pain de mie du croque (sorti tel quel de sa caisse) */
function baseItem(base: string): CardItem {
  const src = sourceOf(base);
  return src.prep ? { raw: src.raw, n: 1, prep: src.prep } : { raw: "painMie", n: 1, prep: null };
}

function single(part: string): CardItem {
  const src = sourceOf(part);
  return { raw: src.raw, n: 1, prep: src.prep };
}

/** L'étape d'un morceau d'assiette */
function stepOf(part: Part): CardStep {
  const baked = splitBaked(part);
  if (baked) return { items: [baseItem(baked.base), ...baked.toppings.map(single)], cook: "four" };
  const cook = cookOf(part);
  if (cook === "marmite") {
    const src = Object.entries(POT).find(([, v]) => v === part)![0];
    return { items: [{ ...single(src), n: POT_FULL }], cook };
  }
  if (cook === "friteuse") return { items: [single(Object.entries(FRY).find(([, v]) => v!.to === part)![0])], cook };
  if (cook === "poele") return { items: [single(Object.entries(PAN).find(([, v]) => v!.to === part)![0])], cook };
  return { items: [single(part)], cook: null };
}

const CACHE = new Map<RecipeId, CardStep[]>();

/** Les étapes d'un plat, dans l'ordre de ses morceaux */
export function recipeCard(r: RecipeId): CardStep[] {
  let c = CACHE.get(r);
  if (!c) {
    c = RECIPES[r].parts.map(stepOf);
    CACHE.set(r, c);
  }
  return c;
}

/** Les noms des aliments crus tels qu'on les dit dans une recette (« 3 oignons ») */
const SAY: Record<string, [string, string, boolean]> = {
  tomate: ["tomate", "tomates", true],
  laitue: ["laitue", "laitues", true],
  oignon: ["oignon", "oignons", false],
  champi: ["champignon", "champignons", false],
  patate: ["pomme de terre", "pommes de terre", true],
  fromage: ["fromage", "fromages", false],
  jambon: ["jambon", "jambons", false],
  steak: ["steak", "steaks", false],
  saucisse: ["saucisse", "saucisses", true],
  poisson: ["poisson", "poissons", false],
  pateCrepe: ["pâte à crêpe", "pâtes à crêpe", true],
  patePizza: ["pâte à pizza", "pâtes à pizza", true],
  pateTarte: ["pâte à tarte", "pâtes à tarte", true],
  pain: ["pain", "pains", false],
  painMie: ["pain de mie", "pains de mie", false],
  sucre: ["sucre", "sucres", false],
  moules: ["moules", "moules", true],
  pomme: ["pomme", "pommes", true],
};

export function sayFood(raw: string, n = 1): string {
  const s = SAY[raw] ?? [raw, raw, false];
  return n > 1 ? `${n} ${s[1]}` : s[0];
}

const PREP_SAY: Record<string, string> = { couteau: "coupé", rouleau: "étalé" };
const COOK_SAY: Record<Tool, string> = {
  couteau: "",
  rouleau: "",
  poele: "à la poêle",
  marmite: "à la marmite",
  friteuse: "à la friteuse",
  four: "au four",
};

/** « a, b et c » */
function list(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} et ${xs[xs.length - 1]}`;
}

/** La recette en une phrase, pour qui lit l'écran (« 3 oignons coupés, à la marmite ») */
export function sayRecipe(r: RecipeId): string {
  return list(
    recipeCard(r).map((s) => {
      const items = list(
        s.items.map((it) => {
          const name = sayFood(it.raw, it.n);
          if (!it.prep) return name;
          const fem = SAY[it.raw]?.[2] ?? false;
          return `${name} ${PREP_SAY[it.prep]!}${fem ? "e" : ""}${it.n > 1 ? "s" : ""}`;
        }),
      );
      return s.cook ? `${items} ${COOK_SAY[s.cook]}` : items;
    }),
  );
}
