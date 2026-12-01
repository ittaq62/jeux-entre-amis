import { describe, expect, it } from "vitest";
import { RECIPE_IDS } from "../../shared/games/toque/food.ts";
import { recipeCard, sayRecipe } from "./recipeCard.ts";

describe("la recette d'un bon de commande", () => {
  it("dit combien d'oignons vont dans la marmite", () => {
    expect(recipeCard("soupeOignon")).toEqual([{ items: [{ raw: "oignon", n: 3, prep: "couteau" }], cook: "marmite" }]);
    expect(sayRecipe("soupeOignon")).toBe("3 oignons coupés à la marmite");
  });

  it("explique chaque plat du jeu, étape par étape, sans rien d'inconnu", () => {
    for (const r of RECIPE_IDS) {
      const steps = recipeCard(r);
      expect(steps.length).toBeGreaterThan(0);
      for (const s of steps) for (const it of s.items) expect(it.raw).toMatch(/^[a-zA-Z]+$/);
      expect(sayRecipe(r)).not.toMatch(/undefined|_/);
    }
  });

  it("met les pizzas, les croques et les tartes au four, garniture comprise", () => {
    expect(sayRecipe("margherita")).toBe("pâte à pizza étalée, fromage coupé et tomate coupée au four");
    expect(sayRecipe("croque")).toBe("pain de mie, fromage coupé et jambon coupé au four");
    expect(sayRecipe("steakFrites")).toBe("steak à la poêle et pomme de terre coupée à la friteuse");
    expect(sayRecipe("salade")).toBe("laitue coupée et tomate coupée");
  });
});
