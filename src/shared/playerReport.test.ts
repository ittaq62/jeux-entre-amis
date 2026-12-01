import { describe, expect, it } from "vitest";
import { CHAT_MAX } from "./protocol.ts";
import {
  cleanLine,
  PLAYER_REPORT_CHAT_LINES,
  PLAYER_REPORT_COMMENT_MAX,
  readPlayerReport,
  readWarning,
  WARNING_MAX,
} from "./playerReport.ts";

// Les caractères invisibles sont fabriqués par leur numéro : écrits tels quels, certains coupent le fichier en deux
const char = (code: number) => String.fromCharCode(code);
const BELL = char(0x07);
const ZERO_WIDTH = char(0x200b);
const LINE_SEPARATOR = char(0x2028);
const RIGHT_TO_LEFT = char(0x202e);
const ISOLATE = char(0x2066);

const ok = (body: unknown) => {
  const read = readPlayerReport(body);
  if ("error" in read) throw new Error(read.error);
  return read.report;
};

describe("lire un signalement de joueur", () => {
  it("refuse ce qui manque", () => {
    expect(readPlayerReport(null)).toEqual({ error: "Signalement vide." });
    expect(readPlayerReport({ reason: "triche" })).toEqual({ error: "Joueur inconnu." });
    expect(readPlayerReport({ targetId: "u1", reason: "pas-une-raison" })).toEqual({ error: "Choisis une raison." });
  });

  it("« autre chose » demande quelques mots", () => {
    expect("error" in readPlayerReport({ targetId: "u1", reason: "autre" })).toBe(true);
    expect("error" in readPlayerReport({ targetId: "u1", reason: "autre", comment: "  ok  " })).toBe(true);
    expect(ok({ targetId: "u1", reason: "autre", comment: "Il me suit de table en table" }).comment).toBe("Il me suit de table en table");
  });

  it("le mot est nettoyé et coupé, la table n'est gardée que si son code est valable", () => {
    const report = ok({ targetId: "u1", reason: "insultes", comment: `  trop\n\n  méchant ${"x".repeat(600)}`, roomCode: " abcd " });
    expect(report.comment!.startsWith("trop méchant x")).toBe(true);
    expect(report.comment).toHaveLength(PLAYER_REPORT_COMMENT_MAX);
    expect(report.roomCode).toBe("ABCD");
    expect(ok({ targetId: "u1", reason: "triche", roomCode: "AB1D" }).roomCode).toBeNull();
    expect(ok({ targetId: "u1", reason: "triche", comment: "   " }).comment).toBeNull();
  });

  it("le chat joint : les derniers messages seulement, nettoyés, sans rien croire du reste", () => {
    const chat: unknown[] = Array.from({ length: 20 }, (_, i) => ({
      userId: `u${i}`,
      name: `Joueur ${i}`,
      text: `message ${i}`,
      at: 1000 + i,
    }));
    chat.push({ userId: "u9", name: "Bob", text: "", at: 5 });
    chat.push({ userId: 42, name: "Zoé", text: `a${RIGHT_TO_LEFT}b${ZERO_WIDTH}c${"y".repeat(400)}`, at: -3 });
    const lines = ok({ targetId: "u1", reason: "spam", chat }).chat;
    expect(lines.length).toBeLessThanOrEqual(PLAYER_REPORT_CHAT_LINES);
    expect(lines.at(-2)!.text).toBe("message 19");
    const last = lines.at(-1)!;
    expect(last.userId).toBeNull();
    expect(last.at).toBe(0);
    expect(last.text.startsWith("a b c")).toBe(true);
    expect(last.text).toHaveLength(CHAT_MAX);
    expect(lines.some((l) => l.name === "Bob")).toBe(false);
    expect(ok({ targetId: "u1", reason: "spam", chat: "pas une liste" }).chat).toEqual([]);
  });
});

describe("les lignes et les avertissements", () => {
  it("une ligne perd ses caractères invisibles et ses retours", () => {
    expect(cleanLine(`  a${BELL}b${LINE_SEPARATOR}c${ISOLATE}d\n e  `, 50)).toBe("a b c d e");
    expect(cleanLine(` ${ZERO_WIDTH} `, 50)).toBeNull();
    expect(cleanLine(12, 50)).toBeNull();
  });

  it("un avertissement trop court est refusé, un trop long coupé", () => {
    expect(readWarning("Arrête")).toBeNull();
    expect(readWarning("Reste correct avec tout le monde.")).toBe("Reste correct avec tout le monde.");
    expect(readWarning("z".repeat(900))).toHaveLength(WARNING_MAX);
  });
});
