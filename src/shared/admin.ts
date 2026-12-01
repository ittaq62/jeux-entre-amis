// Ce que les pages de l'administration reçoivent en plus de la vue d'ensemble (protocol.ts) : les filtres de la liste des
// joueurs, la fiche d'un joueur (son compte, sa table du moment, ses dernières parties, les signalements reçus et
// envoyés, les avertissements) et les annonces déjà envoyées.

import type { AdminPlayerReport, AdminWarning } from "./playerReport.ts";
import type { AdminUser, GameId, PresenceRoom } from "./protocol.ts";

export const USER_FILTERS = ["recent", "online", "new", "reported", "banned", "admins"] as const;
export type UserFilter = (typeof USER_FILTERS)[number];
export const USER_FILTER_NAMES: Record<UserFilter, string> = {
  recent: "Vus récemment",
  online: "En ligne",
  new: "Nouveaux",
  reported: "Signalés",
  banned: "Suspendus",
  admins: "Admins",
};

export const isUserFilter = (value: unknown): value is UserFilter =>
  typeof value === "string" && (USER_FILTERS as readonly string[]).includes(value);

/** Une partie terminée, vue depuis la fiche d'un joueur */
export interface AdminPlayerGame {
  id: string;
  game: GameId;
  variant: string;
  roomCode: string | null;
  startedAt: number;
  endedAt: number;
  /** Sa place (1 = gagnant) */
  rank: number;
  players: { name: string; rank: number; bot: boolean; userId: string | null }[];
}

export interface AdminPlayerSheet {
  user: AdminUser;
  /** La table où il est assis en ce moment */
  room: PresenceRoom | null;
  friends: number;
  games: AdminPlayerGame[];
  received: AdminPlayerReport[];
  sent: AdminPlayerReport[];
  warnings: AdminWarning[];
}

/** Les parties montrées sur la fiche */
export const SHEET_GAMES = 25;

/** Une annonce déjà envoyée à tout le site */
export interface SentAnnouncement {
  id: number;
  text: string;
  from: string | null;
  at: number;
}
