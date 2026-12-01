// Les petits dessins des ingrédients, des plats et des recettes (les bons de commande, l'aide, la carte). Les dessins
// eux-mêmes sont dans foodArt.ts (la scène 3D s'en sert aussi) : ici, on les pose dans la page.

import { Fragment } from "react";
import { RECIPES, type FoodId, type Part, type RecipeId } from "../../shared/games/toque/food.ts";
import { partArt, rawArt, toolArt, TOOL_NAMES, toolBadge, type Tool } from "./foodArt.ts";
import { recipeCard, sayFood } from "./recipeCard.ts";

/** Un dessin de 32 × 32, à la taille voulue (le dessin est fait par nous, jamais par ce qu'un joueur écrit) */
function Art({ html, size, className = "tq-icon" }: { html: string; size: number; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 32 32"
      width={size}
      height={size}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** Un morceau d'assiette (un aliment, une soupe, un fond cuit) */
export function PartIcon({ part, size = 30 }: { part: Part; size?: number }) {
  return <Art html={partArt(part)} size={size} />;
}

/** L'aliment brut d'une caisse */
export function FoodIcon({ food, size = 28 }: { food: FoodId | "painMie"; size?: number }) {
  return <Art html={rawArt(food)} size={size} />;
}

/** Un poste, sur sa pastille */
export function ToolIcon({ tool, size = 22 }: { tool: Tool; size?: number }) {
  return <Art html={toolArt(tool)} size={size} className="tq-icon tq-tool" />;
}

/** Le plat d'une commande : sur une assiette, ce qu'il y a dessus */
export function DishIcon({ recipe, size = 44 }: { recipe: RecipeId; size?: number }) {
  const parts = RECIPES[recipe].parts;
  return (
    <span className="tq-dish" style={{ width: size, height: size }}>
      <svg viewBox="0 0 44 44" width={size} height={size} aria-hidden="true">
        <ellipse cx="22" cy="25.5" rx="20.5" ry="14.5" fill="#fbfaf6" stroke="#3a2416" strokeWidth="1.4" />
        <ellipse cx="22" cy="25.5" rx="14.5" ry="9.5" fill="none" stroke="#e4dccb" strokeWidth="1.2" />
      </svg>
      <span className="tq-dish-parts">
        {parts.map((p, i) => (
          <PartIcon key={i} part={p} size={parts.length > 2 ? size * 0.42 : parts.length > 1 ? size * 0.52 : size * 0.7} />
        ))}
      </span>
    </span>
  );
}

/** Un ingrédient de recette : l'aliment cru, son geste à la planche en coin, et combien il en faut */
function Ingredient({ raw, n, prep, size }: { raw: string; n: number; prep: Tool | null; size: number }) {
  const html = rawArt(raw) + (prep ? toolBadge(prep, 15, 15, 17) : "");
  return (
    <span className="tq-ing">
      <Art html={html} size={size} />
      {n > 1 && <b className="tq-ing-n num">×{n}</b>}
    </span>
  );
}

/**
 * La recette d'un plat en images : chaque étape (ses ingrédients, puis le poste où ils cuisent), séparées par « + ».
 * « 3 oignons coupés → marmite » se lit d'un coup d'œil, quantité comprise.
 */
export function RecipeSteps({ recipe, size = 22, className = "" }: { recipe: RecipeId; size?: number; className?: string }) {
  const steps = recipeCard(recipe);
  return (
    <span className={`tq-steps ${className}`}>
      {steps.map((s, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <span className="tq-steps-plus" aria-hidden="true">
              +
            </span>
          )}
          <span
            className="tq-step"
            title={s.items.map((it) => sayFood(it.raw, it.n)).join(", ") + (s.cook ? `, ${TOOL_NAMES[s.cook]}` : "")}
          >
            {s.items.map((it, j) => (
              <Ingredient key={j} raw={it.raw} n={it.n} prep={it.prep} size={size} />
            ))}
            {s.cook && (
              <>
                <svg className="tq-steps-arrow" viewBox="0 0 10 16" width={size * 0.36} height={size * 0.6} aria-hidden="true">
                  <path d="M2 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <ToolIcon tool={s.cook} size={size * 0.95} />
              </>
            )}
          </span>
        </Fragment>
      ))}
    </span>
  );
}
