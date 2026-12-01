import { RECIPES } from "../../shared/games/toque/food.ts";
import { KITCHENS, menuOf, type KitchenId } from "../../shared/games/toque/kitchens.ts";
import { MODE_NAMES, type ToqueConfig } from "../../shared/games/toque/net.ts";
import { DishIcon, RecipeSteps } from "./FoodIcon.tsx";
import { sayRecipe } from "./recipeCard.ts";

/** Ce qui rend chaque cuisine difficile, en une phrase */
const HAZARD_HELP: Record<string, string> = {
  tangage: "Le bateau tangue : à chaque vague, tout le monde glisse d'un bord à l'autre.",
  tables: "Les tables de la cantine glissent sur leurs rails : ne reste pas dans leur chemin.",
  vent: "Sur les toits, le drapeau annonce la rafale : ne traverse pas la planche à ce moment-là.",
  charrettes: "Les charrettes du marché traversent l'allée : attends qu'elles soient passées.",
  verglas: "La terrasse est verglacée : on y glisse, on y freine mal.",
  wagons: "Quand le train siffle, les deux wagons se séparent un moment : on lance par-dessus l'écart.",
  radeau: "Le radeau fait la navette entre les deux rives ; on peut aussi lancer les ingrédients d'une rive à l'autre.",
  banquet: "Les tables du banquet glissent, et tout le village a faim.",
};

/** Les règles de la table en une ligne (au salon, et dans « Règles » en pleine partie) */
export function toqueSummary(cfg: ToqueConfig, alone: boolean): string {
  return [
    MODE_NAMES[cfg.mode],
    KITCHENS[cfg.kitchen].name,
    cfg.rush ? "coup de feu" : null,
    cfg.mode !== "duel" && alone ? (cfg.solo === "commis" ? "avec un commis" : "deux chefs à toi") : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Les équipes en une phrase (le duel), ou rien */
export function toqueTeams(cfg: ToqueConfig): string | null {
  return cfg.mode === "duel" ? "deux brigades face à face, chacune sa cuisine et les mêmes commandes ; la meilleure caisse gagne." : null;
}

/** « du bistrot de Mémé », « de la crêperie du port » */
function ofKitchen(name: string): string {
  if (name.startsWith("Le ")) return `du ${name.slice(3)}`;
  if (name.startsWith("Les ")) return `des ${name.slice(4)}`;
  if (name.startsWith("La ")) return `de la ${name.slice(3)}`;
  if (name.startsWith("L'")) return `de l'${name.slice(2)}`;
  return `de ${name}`;
}

/** Comment jouer : les plats de cette cuisine (leur recette pas à pas), le service, les gestes, les postes */
export function HowToPlay({ kitchen, twoChefs = false }: { kitchen: KitchenId; twoChefs?: boolean }) {
  const def = KITCHENS[kitchen];
  return (
    <div className="tq-howto">
      <h3>Au menu {ofKitchen(def.name)}</h3>
      <ul className="tq-howto-menu">
        {menuOf(kitchen).map((r) => (
          <li key={r}>
            <DishIcon recipe={r} size={44} />
            <span>
              <strong>{RECIPES[r].name}</strong>
              <RecipeSteps recipe={r} size={24} />
              <small>{sayRecipe(r)}.</small>
            </span>
          </li>
        ))}
      </ul>
      <p className="tq-howto-legend">
        Le petit couteau : à couper sur la planche (ou à étaler, pour une pâte). La flèche : où ça cuit. « ×3 » : il en faut trois dans la
        même marmite. Au-dessus d'une marmite ou d'une assiette, une bulle montre ce qu'il y a dedans ; elle se borde de vert quand
        l'assiette est prête à servir.
      </p>
      <h3>Le service</h3>
      <p>
        Les bons tombent en haut de l'écran : prépare le plat, dresse-le sur une assiette et pose-le sur le <strong>passe</strong> (le
        comptoir rouge et or sous les lampes, avec son tapis à chevrons et sa cloche qui flotte au-dessus) avant que le temps du bon soit
        écoulé. Servir vite rapporte un pourboire ; servir les bons dans l'ordre (le plus ancien est entouré) fait grimper l'
        <strong>enchaînement</strong> jusqu'à ×4. Un bon raté coûte des points.
      </p>
      <h3>Les gestes</h3>
      <ul>
        <li>
          <strong>Prendre / poser</strong> (Espace, A à la manette) : prendre ce qui est devant toi, ou le poser. Une assiette en main
          ramasse ce qui va dessus ; une marmite se verse dans l'assiette.
        </li>
        <li>
          <strong>Utiliser</strong> (E, X) : couper sur la planche, laver à l'évier, tenir l'extincteur. Avec un ingrédient en main : le{" "}
          <strong>lancer</strong> (un autre chef peut le rattraper).
        </li>
        <li>
          <strong>Élan</strong> (Maj, B) : une petite accélération (et on bouscule).
        </li>
        {twoChefs && (
          <li>
            <strong>Changer de chef</strong> (Tab, Y) : passer à ton autre chef. Celui que tu laisses continue de couper ou de laver.
          </li>
        )}
      </ul>
      <h3>La cuisine</h3>
      <ul>
        <li>On coupe sur la planche, on cuit à la poêle, on mijote dans la marmite (trois fois la même chose), on frit, on enfourne.</li>
        <li>Ce qui est cuit finit par brûler : un bip prévient, puis le feu prend et gagne les voisins. L'extincteur l'éteint.</li>
        {def.washing && <li>Les assiettes servies reviennent sales au retour : à l'évier, puis elles sèchent sur l'égouttoir.</li>}
        {def.hazard && <li>{HAZARD_HELP[def.hazard]}</li>}
      </ul>
    </div>
  );
}
