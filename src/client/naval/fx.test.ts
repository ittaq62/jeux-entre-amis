// Bataille navale : pendant le trajet d'un tir, seules les cases qu'il révèle attendent l'impact. Une torpille traverse
// aussi des cases déjà visées (navire déjà touché, épave, eau déjà vue) : leur marque ne doit pas clignoter.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NavalEvent } from "../../shared/games/naval/engine.ts";
import { usePrefs } from "../stores/prefs.ts";
import { playNavalEvents, resetNavalFx, revealedCells, TORPEDO_CELL_MS, useNavalFx } from "./fx.ts";

type Shot = Extract<NavalEvent, { type: "shot" }>;

const torpedo = (path: number[], result: Shot["result"] = "hit"): Shot => ({
  type: "shot",
  by: "a",
  target: "b",
  cell: path[path.length - 1]!,
  result,
  weapon: "torpedo",
  path,
});

describe("revealedCells", () => {
  it("une torpille ne révèle que les cases neuves de son trajet", () => {
    const shot = new Set([1, 2]);
    expect(revealedCells(torpedo([0, 1, 2, 3]), (c) => shot.has(c))).toEqual([0, 3]);
  });

  it("une torpille qui finit dans une eau déjà vue ne la cache pas", () => {
    const shot = new Set([9]);
    expect(revealedCells(torpedo([5, 6, 7, 8, 9], "miss"), (c) => shot.has(c))).toEqual([5, 6, 7, 8]);
  });

  it("un obus de barrage ou un tir simple révèle sa case", () => {
    const shell: Shot = { type: "shot", by: "a", target: "b", cell: 12, result: "hit", weapon: "barrage" };
    expect(revealedCells(shell, () => false)).toEqual([12]);
    expect(revealedCells({ ...shell, weapon: undefined }, () => false)).toEqual([12]);
  });
});

describe("playNavalEvents", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    usePrefs.setState({ sound: false, haptics: false });
    resetNavalFx();
  });
  afterEach(() => {
    vi.useRealTimers();
    resetNavalFx();
  });

  it("les cases déjà touchées sur le trajet d'une torpille gardent leur marque", () => {
    // Le navire en 2-3-4 était déjà touché en 2 et 3 : la torpille les traverse et frappe en 4
    const before = new Set([2, 3]);
    playNavalEvents([torpedo([0, 1, 2, 3, 4])], "a", true, (board, c) => board === "b" && before.has(c));
    expect([...(useNavalFx.getState().pending.b ?? [])].sort((x, y) => x - y)).toEqual([0, 1, 4]);
    // À l'impact, plus rien n'attend
    vi.advanceTimersByTime(5 * TORPEDO_CELL_MS + 200);
    expect(useNavalFx.getState().pending.b ?? []).toEqual([]);
  });

  it("sans ce qui était visé avant, toutes les cases attendent l'impact (comme avant)", () => {
    playNavalEvents([torpedo([0, 1, 2])], "a", true);
    expect([...(useNavalFx.getState().pending.b ?? [])].sort((x, y) => x - y)).toEqual([0, 1, 2]);
  });

  it("une case visée plus tôt dans la même mise à jour n'attend pas la torpille suivante", () => {
    const shell: Shot = { type: "shot", by: "c", target: "b", cell: 1, result: "miss" };
    playNavalEvents([shell, torpedo([0, 1, 2])], "a", true, () => false);
    // La case 1 n'attend que l'obus qui l'a visée
    expect((useNavalFx.getState().pending.b ?? []).filter((c) => c === 1)).toHaveLength(1);
  });

  it("le barrage attend chacun de ses obus", () => {
    const shells: Shot[] = [10, 11, 9, 20, 0].map((cell) => ({
      type: "shot",
      by: "a",
      target: "b",
      cell,
      result: "miss",
      weapon: "barrage",
    }));
    playNavalEvents(shells, "a", true, () => false);
    expect([...(useNavalFx.getState().pending.b ?? [])].sort((x, y) => x - y)).toEqual([0, 9, 10, 11, 20]);
  });
});
