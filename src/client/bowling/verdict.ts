// Ce qu'on annonce après un lancer, en grand au milieu de l'écran (en partie comme au lancer d'essai)

import type { ThrowRecord } from "../../shared/games/bowling/match.ts";
import { isSplit, leaveName } from "../../shared/games/bowling/score.ts";

export interface Banner {
  key: number;
  text: string;
  sub?: string;
  tone: "great" | "good" | "info" | "bad";
}

/** Ce qu'on annonce après un lancer */
export function verdict(rec: ThrowRecord, run: number, mine: boolean, name: string): Banner | null {
  const left = rec.standing.map((p) => p.n);
  const cleared = rec.down.length === rec.rack.length;
  const full = rec.rack.length === 10;
  const who = mine ? "" : `${name} · `;
  if (cleared && full) {
    const text = run >= 3 ? "Dinde !" : run === 2 ? "Double !" : "Strike !";
    return { key: 0, text, sub: run >= 3 ? `${who}${run} strikes de suite` : who ? name : undefined, tone: "great" };
  }
  if (cleared) {
    const split = isSplit(rec.rack.map((p) => p.n));
    return { key: 0, text: split ? "Split relevé !" : "Spare !", sub: who ? name : undefined, tone: split ? "great" : "good" };
  }
  if (rec.gutter && rec.down.length === 0) return { key: 0, text: "Dans la rigole !", sub: who ? name : undefined, tone: "bad" };
  if (full && isSplit(left)) return { key: 0, text: "Split !", sub: `${who}${leaveName(left)}`, tone: "info" };
  const n = rec.down.length;
  return { key: 0, text: n === 0 ? "Raté" : `${n} quille${n > 1 ? "s" : ""}`, sub: who ? name : undefined, tone: n >= 7 ? "good" : "info" };
}
