// Signaler un joueur : la raison, un mot facultatif, et ce qui permet à l'admin de juger (la table, la dernière partie
// jouée ensemble, les derniers messages du chat tels que les a vus celui qui signale). Le joueur signalé n'en sait rien.
// L'admin classe, avertit (le joueur lit le message à sa prochaine visite) ou suspend.

import { isRoomCode } from "./app.ts";
import { CHAT_MAX, type AdminUser, type GameId, type PublicUser, type RoomStatus, type TableGame } from "./protocol.ts";

export const PLAYER_REPORT_REASONS = ["insultes", "triche", "antijeu", "pseudo", "spam", "autre"] as const;
export type PlayerReportReason = (typeof PLAYER_REPORT_REASONS)[number];

export const PLAYER_REPORT_REASON_NAMES: Record<PlayerReportReason, string> = {
  insultes: "Insultes ou propos blessants",
  triche: "Triche",
  antijeu: "Anti-jeu",
  pseudo: "Pseudo ou photo déplacés",
  spam: "Spam ou publicité",
  autre: "Autre chose",
};

/** Ce que la raison recouvre, sous son nom dans la fenêtre */
export const PLAYER_REPORT_REASON_HINTS: Record<PlayerReportReason, string> = {
  insultes: "Dans le chat ou dans son pseudo : insultes, moqueries, propos racistes ou sexistes.",
  triche: "Il gagne d'une façon qui n'est pas possible en jouant normalement.",
  antijeu: "Il quitte exprès, bloque la partie ou joue pour la gâcher aux autres.",
  pseudo: "Son pseudo ou sa photo n'ont rien à faire sur un site de jeux entre amis.",
  spam: "Il envoie le même message en boucle ou fait de la pub.",
  autre: "Dis-nous en quelques mots ce qui s'est passé.",
};

/** Le mot facultatif (obligatoire pour « autre chose ») */
export const PLAYER_REPORT_COMMENT_MAX = 400;
export const PLAYER_REPORT_COMMENT_MIN = 5;
/** Les messages du chat joints : les derniers, coupés comme le chat les coupe */
export const PLAYER_REPORT_CHAT_LINES = 15;
/** Un même joueur ne signale pas plus de huit fois par jour */
export const PLAYER_REPORTS_PER_DAY = 8;
/** Les messages du chat joints s'effacent au bout de 90 jours, le signalement au bout d'un an */
export const PLAYER_REPORT_CHAT_DAYS = 90;
export const PLAYER_REPORT_KEEP_DAYS = 365;
/** Au-delà, la requête n'est même pas lue */
export const PLAYER_REPORT_BODY_MAX = 16 * 1024;

/** Un message du chat joint au signalement, tel que l'a vu celui qui signale */
export interface ReportedChatLine {
  /** Le compte qui l'a écrit (null : un message du jeu ou d'un bot) */
  userId: string | null;
  name: string;
  text: string;
  at: number;
}

export interface PlayerReportInput {
  targetId: string;
  reason: PlayerReportReason;
  comment: string | null;
  roomCode: string | null;
  chat: ReportedChatLine[];
}

/** Ce que le serveur a vu lui-même au moment du signalement : rien ici ne vient du navigateur */
export interface PlayerReportContext {
  /** La table d'où vient le signalement, si elle était encore ouverte */
  table: { code: string; game: TableGame; variant: string; status: RoomStatus; names: string[] } | null;
  /** La dernière partie terminée qu'ils ont jouée ensemble (à cette table, ou depuis une semaine si le signalement vient du profil) */
  sharedGame: {
    game: GameId;
    variant: string;
    roomCode: string | null;
    endedAt: number;
    players: { name: string; rank: number; bot: boolean; userId: string | null }[];
  } | null;
  /** Où était le joueur signalé à cet instant */
  targetRoom: { code: string; game: TableGame } | null;
}

export type PlayerReportStatus = "new" | "dismissed" | "warned" | "banned";
export const PLAYER_REPORT_STATUS_NAMES: Record<PlayerReportStatus, string> = {
  new: "À traiter",
  dismissed: "Classé",
  warned: "Averti",
  banned: "Suspendu",
};

export interface AdminPlayerReport {
  id: number;
  /** null : l'auteur a supprimé son compte depuis */
  reporter: PublicUser | null;
  target: PublicUser;
  reason: PlayerReportReason;
  comment: string | null;
  roomCode: string | null;
  context: PlayerReportContext | null;
  /** null : aucun message joint, ou effacés au bout de 90 jours */
  chat: ReportedChatLine[] | null;
  status: PlayerReportStatus;
  handledAt: number | null;
  handledBy: string | null;
  createdAt: number;
}

/** Un joueur signalé, avec ses signalements de l'année (ceux à traiter d'abord) */
export interface AdminReportedPlayer {
  user: AdminUser;
  /** Encore à traiter */
  pending: number;
  /** Personnes différentes qui l'ont signalé (sur l'année) */
  reporters: number;
  warnings: number;
  lastAt: number;
  reports: AdminPlayerReport[];
}

export interface AdminModeration {
  players: AdminReportedPlayer[];
}

/** Ce que l'admin fait d'un joueur signalé : classer, avertir (avec un message), suspendre */
export type ModerationAction = { action: "dismiss" } | { action: "warn"; message: string } | { action: "ban"; reason?: string };

export const WARNING_MAX = 400;
export const WARNING_MIN = 10;

/** Le message d'avertissement proposé pour chaque raison (l'admin le relit et le change à sa guise) */
export const WARNING_TEMPLATES: Record<PlayerReportReason, string> = {
  insultes:
    "Des joueurs nous ont signalé des propos blessants de ta part. Ici on joue entre amis : reste correct avec tout le monde, sinon ton compte sera suspendu.",
  triche: "Des joueurs nous ont signalé une partie qui ressemble à de la triche. Joue à la loyale, sinon ton compte sera suspendu.",
  antijeu:
    "Des joueurs nous ont signalé que tu gâches des parties (départs exprès, blocages). Joue le jeu jusqu'au bout, sinon ton compte sera suspendu.",
  pseudo: "Ton pseudo ou ta photo ne conviennent pas à un site de jeux entre amis. Change-les vite, sinon ton compte sera suspendu.",
  spam: "Des joueurs nous ont signalé des messages en boucle ou de la publicité de ta part. Arrête, sinon ton compte sera suspendu.",
  autre: "Des joueurs nous ont signalé ton comportement. Reste correct avec tout le monde, sinon ton compte sera suspendu.",
};

/** Un avertissement, tel que le joueur le lit */
export interface PlayerWarning {
  id: number;
  message: string;
  at: number;
}

/** Un avertissement, tel que l'admin le retrouve sur la fiche */
export interface AdminWarning extends PlayerWarning {
  from: string | null;
  seenAt: number | null;
}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value);

export const isPlayerReportStatus = (value: unknown): value is PlayerReportStatus =>
  isOneOf(["new", "dismissed", "warned", "banned"] as const, value);

/** Une ligne de texte : sans caractères de contrôle ni d'inversion, espaces resserrés, coupée à `max` ; null si vide */
export function cleanLine(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  const text = raw
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, max) : null;
}

function chatLines(raw: unknown): ReportedChatLine[] {
  if (!Array.isArray(raw)) return [];
  const lines: ReportedChatLine[] = [];
  for (const item of raw.slice(-PLAYER_REPORT_CHAT_LINES)) {
    if (!item || typeof item !== "object") continue;
    const m = item as Record<string, unknown>;
    const name = cleanLine(m.name, 40);
    const text = cleanLine(m.text, CHAT_MAX);
    if (!name || !text) continue;
    const at = typeof m.at === "number" && Number.isFinite(m.at) && m.at > 0 ? Math.round(m.at) : 0;
    const userId = typeof m.userId === "string" && m.userId.length <= 64 ? m.userId : null;
    lines.push({ userId, name, text, at });
  }
  return lines;
}

/** Ce que le navigateur envoie, lu sans rien croire : l'auteur, c'est le compte de la session */
export function readPlayerReport(body: unknown): { report: PlayerReportInput } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Signalement vide." };
  const b = body as Record<string, unknown>;
  if (typeof b.targetId !== "string" || !b.targetId || b.targetId.length > 64) return { error: "Joueur inconnu." };
  if (!isOneOf(PLAYER_REPORT_REASONS, b.reason)) return { error: "Choisis une raison." };
  const comment = cleanLine(b.comment, PLAYER_REPORT_COMMENT_MAX);
  if (b.reason === "autre" && (comment?.length ?? 0) < PLAYER_REPORT_COMMENT_MIN)
    return { error: "Dis-nous en quelques mots ce qui s'est passé." };
  const code = typeof b.roomCode === "string" ? b.roomCode.trim().toUpperCase() : "";
  return {
    report: {
      targetId: b.targetId,
      reason: b.reason,
      comment,
      roomCode: isRoomCode(code) ? code : null,
      chat: chatLines(b.chat),
    },
  };
}

/** Le message d'un avertissement, relu ; null s'il est trop court */
export function readWarning(raw: unknown): string | null {
  const text = cleanLine(raw, WARNING_MAX);
  return text && text.length >= WARNING_MIN ? text : null;
}
