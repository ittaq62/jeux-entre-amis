import { sanitizeAvatar, seededAvatar, type AvatarConfig } from "../shared/avatar.ts";
import {
  earnedAchievements,
  earnedBricksAchievements,
  earnedCapitaleAchievements,
  earnedMecheAchievements,
  earnedBolidesAchievements,
  earnedCramponsAchievements,
  earnedCulbuteAchievements,
  earnedMinigolfAchievements,
  earnedBowlingAchievements,
  earnedBillardAchievements,
  earnedCourAchievements,
  earnedToqueAchievements,
  earnedEscarmoucheAchievements,
  earnedNavalAchievements,
  earnedTourAchievements,
} from "../shared/achievements.ts";
import type { VersusRow } from "../shared/headToHead.ts";
import type { CapitaleSettings, CapitaleStats, EndMode } from "../shared/games/capitale/engine.ts";
import type { FuseMode, MecheSettings, MecheStats } from "../shared/games/meche/engine.ts";
import type { BolidesSettings, RacerStats } from "../shared/games/bolides/race.ts";
import type { CramponsConfig } from "../shared/games/crampons/view.ts";
import type { CulbuteConfig, CulbuteRecordStats } from "../shared/games/culbute/view.ts";
import type { MinigolfConfig } from "../shared/games/minigolf/match.ts";
import type { MinigolfRecordStats } from "../shared/games/minigolf/net.ts";
import type { BowlingConfig } from "../shared/games/bowling/match.ts";
import type { BowlingRecordStats } from "../shared/games/bowling/net.ts";
import type { BillardConfig } from "../shared/games/billard/match.ts";
import type { BillardRecordStats } from "../shared/games/billard/net.ts";
import type { CourConfig } from "../shared/games/cour/config.ts";
import type { CourRecordStats } from "../shared/games/cour/net.ts";
import type { ToqueConfig, ToqueRecordStats } from "../shared/games/toque/net.ts";
import type { EscarmoucheSettings, Mode as EscarmoucheMode } from "../shared/games/escarmouche/rules.ts";
import type { TrackId } from "../shared/games/bolides/track.ts";
import type { BricksMode, BricksSettings } from "../shared/games/bricks/engine.ts";
import type { BricksStats } from "../shared/games/bricks/view.ts";
import { botElo, ELO_START, eloChanges } from "../shared/elo.ts";
import type { NavalMode, NavalSettings, NavalStats } from "../shared/games/naval/engine.ts";
import type { FriendEntry, GameId, Me, PublicUser, TableGame } from "../shared/protocol.ts";
import type { TourGameLine, TourGameResult, TourSettings } from "../shared/tour.ts";
import type { PlayerStats, UnoSettings } from "../shared/games/uno/engine.ts";
import { gameCredit, sharedRanks, timedPoints, wonGame } from "../shared/ranking.ts";
import { usableWear } from "../shared/shop.ts";
import type { UserRow } from "./auth.ts";
import { albumSummary } from "./cards.ts";
import { recordPlayDays } from "./streak.ts";
import { randomId } from "./util.ts";

export function parseAvatar(raw: string, seed: string): AvatarConfig {
  try {
    return sanitizeAvatar(JSON.parse(raw)) ?? seededAvatar(seed);
  } catch {
    return seededAvatar(seed);
  }
}

/**
 * L'avatar enregistré, sans ce qui s'achète (quand ses achats sont effacés) : le nouveau JSON, ou null s'il n'y a
 * rien à changer (rien de payant sur lui, ou un avatar jamais enregistré).
 */
export function withoutPaidWear(raw: string): string | null {
  let clean: AvatarConfig | null = null;
  try {
    clean = sanitizeAvatar(JSON.parse(raw));
  } catch {
    return null;
  }
  if (!clean?.wear) return null;
  const { wear, ...base } = clean;
  const free = usableWear(wear, new Set());
  if (free && Object.keys(free).length === Object.keys(wear).length) return null;
  return JSON.stringify(free ? { ...base, wear: free } : base);
}

export function toPublic(row: Pick<UserRow, "id" | "pseudo" | "avatar" | "photo_version"> & { is_admin?: number }): PublicUser {
  return {
    id: row.id,
    pseudo: row.pseudo ?? "Anonyme",
    avatar: parseAvatar(row.avatar, row.id),
    photo: row.photo_version,
    ...(row.is_admin ? { admin: true as const } : {}),
  };
}

export function toMe(row: UserRow): Me {
  return { ...toPublic(row), email: row.email, createdAt: row.created_at };
}

export const isAdmin = (row: Pick<UserRow, "is_admin">) => row.is_admin === 1;

/**
 * Les parties jouées à la même table par deux comptes, de la plus récente à la plus ancienne (200 au plus), avec la place
 * de chacun : de quoi faire leur face-à-face (shared/headToHead.ts).
 */
export async function versusRows(db: D1Database, me: string, other: string): Promise<VersusRow[]> {
  const { results } = await db
    .prepare(
      `SELECT g.game AS game, g.ended_at AS endedAt, a.rank AS mine, b.rank AS theirs
         FROM game_players a
         JOIN game_players b ON b.game_id = a.game_id
         JOIN games g ON g.id = a.game_id
        WHERE a.user_id = ?1 AND b.user_id = ?2
        ORDER BY g.ended_at DESC
        LIMIT 200`,
    )
    .bind(me, other)
    .all<VersusRow>();
  return results;
}

export async function findUserByPseudo(db: D1Database, pseudo: string): Promise<UserRow | null> {
  return db.prepare("SELECT * FROM users WHERE pseudo = ? COLLATE NOCASE").bind(pseudo).first<UserRow>();
}

// ---------------------------------------------------------------------------
// Amis
// ---------------------------------------------------------------------------

function pair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

interface FriendRow {
  user_a: string;
  user_b: string;
  requested_by: string;
  status: "pending" | "accepted";
  id: string;
  pseudo: string | null;
  avatar: string;
  photo_version: number;
  is_admin: number;
}

export async function listFriends(db: D1Database, userId: string): Promise<Omit<FriendEntry, "online" | "room">[]> {
  const { results } = await db
    .prepare(
      `SELECT f.user_a, f.user_b, f.requested_by, f.status, u.id, u.pseudo, u.avatar, u.photo_version, u.is_admin
       FROM friendships f JOIN users u ON u.id = CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END
       WHERE (f.user_a = ?1 OR f.user_b = ?1) AND u.pseudo IS NOT NULL
       ORDER BY u.pseudo COLLATE NOCASE`,
    )
    .bind(userId)
    .all<FriendRow>();
  return results.map((r) => ({
    user: toPublic(r),
    status: r.status === "accepted" ? "accepted" : r.requested_by === userId ? "outgoing" : "incoming",
  }));
}

export async function acceptedFriendIds(db: D1Database, userId: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT CASE WHEN user_a = ?1 THEN user_b ELSE user_a END AS id FROM friendships
       WHERE (user_a = ?1 OR user_b = ?1) AND status = 'accepted'`,
    )
    .bind(userId)
    .all<{ id: string }>();
  return results.map((r) => r.id);
}

export async function areFriends(db: D1Database, a: string, b: string): Promise<boolean> {
  const [x, y] = pair(a, b);
  const row = await db
    .prepare("SELECT 1 AS ok FROM friendships WHERE user_a = ? AND user_b = ? AND status = 'accepted'")
    .bind(x, y)
    .first();
  return row !== null;
}

/** Demande d'ami ; si l'autre avait deja demande, l'amitie est acceptee directement. */
export async function requestFriend(db: D1Database, from: string, to: string): Promise<"sent" | "accepted" | "already"> {
  const [a, b] = pair(from, to);
  const existing = await db
    .prepare("SELECT requested_by, status FROM friendships WHERE user_a = ? AND user_b = ?")
    .bind(a, b)
    .first<{ requested_by: string; status: string }>();
  if (existing) {
    if (existing.status === "accepted" || existing.requested_by === from) return "already";
    await db.prepare("UPDATE friendships SET status = 'accepted' WHERE user_a = ? AND user_b = ?").bind(a, b).run();
    return "accepted";
  }
  await db
    .prepare("INSERT INTO friendships (user_a, user_b, requested_by, status, created_at) VALUES (?, ?, ?, 'pending', ?)")
    .bind(a, b, from, Date.now())
    .run();
  return "sent";
}

export async function acceptFriend(db: D1Database, me: string, other: string): Promise<boolean> {
  const [a, b] = pair(me, other);
  const res = await db
    .prepare("UPDATE friendships SET status = 'accepted' WHERE user_a = ? AND user_b = ? AND status = 'pending' AND requested_by = ?")
    .bind(a, b, other)
    .run();
  return res.meta.changes > 0;
}

export async function removeFriend(db: D1Database, me: string, other: string): Promise<void> {
  const [a, b] = pair(me, other);
  await db.prepare("DELETE FROM friendships WHERE user_a = ? AND user_b = ?").bind(a, b).run();
}

// ---------------------------------------------------------------------------
// Statistiques, succes, classement
// ---------------------------------------------------------------------------

export interface StatTotals {
  played: number;
  drawn: number;
  penaltyCards: number;
  plusGiven: number;
  unoCalls: number;
  caughtOthers: number;
  gotCaught: number;
  challengesWon: number;
  challengesLost: number;
  skipsGiven: number;
  wildsPlayed: number;
  maxHand: number;
  biggestStackTaken: number;
  eliminated: number;
  points: number;
}

const SUM_KEYS = [
  "played",
  "drawn",
  "penaltyCards",
  "plusGiven",
  "unoCalls",
  "caughtOthers",
  "gotCaught",
  "challengesWon",
  "challengesLost",
  "skipsGiven",
  "wildsPlayed",
] as const;
const MAX_KEYS = ["maxHand", "biggestStackTaken"] as const;

function emptyTotals(): StatTotals {
  return {
    played: 0,
    drawn: 0,
    penaltyCards: 0,
    plusGiven: 0,
    unoCalls: 0,
    caughtOthers: 0,
    gotCaught: 0,
    challengesWon: 0,
    challengesLost: 0,
    skipsGiven: 0,
    wildsPlayed: 0,
    maxHand: 0,
    biggestStackTaken: 0,
    eliminated: 0,
    points: 0,
  };
}

export function parseTotals(raw: string | null): StatTotals {
  try {
    return { ...emptyTotals(), ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return emptyTotals();
  }
}

export interface GameRecordPlayer {
  seat: number;
  userId: string | null;
  name: string;
  isBot: boolean;
  rank: number;
  score: number;
  eliminated: boolean;
  /** Plus à la table à la fin (parti, déconnecté, absent : un bot jouait pour lui) : la partie ne compte pas pour sa série */
  absent?: boolean;
  /**
   * Quand il s'est assis, s'il est arrivé la partie commencée (Crampons, Escarmouche) : ses points se comptent sur le temps
   * qu'il a joué, pas sur toute la partie. Une heure d'avant le départ ne change rien.
   */
  joinedAt?: number | null;
  /** Équipe en 2 contre 2 */
  team?: number | null;
  stats:
    | PlayerStats
    | NavalRecordStats
    | BricksStats
    | CapitaleStats
    | MecheStats
    | BolidesRecordStats
    | CramponsRecordStats
    | CulbuteRecordStats
    | MinigolfRecordStats
    | BowlingRecordStats
    | BillardRecordStats
    | CourRecordStats
    | ToqueRecordStats
    | EscarmoucheRecordStats;
}

/** Stats d'une partie d'Escarmouche pour un soldat */
export interface EscarmoucheRecordStats {
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  damage: number;
  shots: number;
  hits: number;
  captures: number;
  returns: number;
  zone: number;
  /** Sa meilleure série d'éliminations sans tomber */
  best: number;
  knives: number;
  grenadeKills: number;
  points: number;
  won: number;
}

/** Stats d'un match de Crampons pour un joueur : celles de son équipe, et ses propres buts */
export interface CramponsRecordStats {
  goals: number;
  conceded: number;
  shots: number;
  onTarget: number;
  passes: number;
  passesOk: number;
  myGoals: number;
}

/** Elo de chaque joueur humain après la partie, et ce qu'il a gagné ou perdu */
export type EloResults = Record<string, { elo: number; delta: number; points: number; minutes: number }>;

/** Stats d'une course de Bolides, avec son temps (0 : pas arrivé) */
export type BolidesRecordStats = RacerStats & { time: number };

/** Stats d'une bataille navale, avec les navires restés à flot */
export type NavalRecordStats = NavalStats & { afloat: number };

export type GameRecord = {
  roomCode: string;
  startedAt: number;
  endedAt: number;
  rounds: number;
  players: GameRecordPlayer[];
} & (
  | { game: "uno"; settings: UnoSettings }
  | { game: "naval"; settings: NavalSettings; mode: NavalMode }
  | { game: "bricks"; settings: BricksSettings; mode: BricksMode }
  | { game: "capitale"; settings: CapitaleSettings; mode: EndMode }
  | { game: "meche"; settings: MecheSettings; mode: FuseMode }
  | { game: "bolides"; settings: BolidesSettings; mode: TrackId }
  | { game: "crampons"; settings: CramponsConfig; mode: string }
  | { game: "culbute"; settings: CulbuteConfig; mode: string }
  | { game: "minigolf"; settings: MinigolfConfig; mode: string }
  | { game: "bowling"; settings: BowlingConfig; mode: string }
  | { game: "billard"; settings: BillardConfig; mode: string }
  | { game: "cour"; settings: CourConfig; mode: string }
  /** Toque ! : en brigade (sans adversaire), `coopStars` (les étoiles du service) fait les points et la victoire */
  | { game: "toque"; settings: ToqueConfig; mode: string; coopStars?: number }
  | { game: "escarmouche"; settings: EscarmoucheSettings; mode: EscarmoucheMode }
);

/** Cumul des stats de Briques : on additionne, sauf les records (combo, meilleur 40 lignes). */
function mergeBricksTotals(raw: string | null, stats: BricksStats, sprintTime: number | null): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  for (const key of ["lines", "sent", "received", "pieces", "tetrises", "tspins", "allClears", "kos", "deaths", "roundsWon"] as const) {
    totals[key] = (totals[key] ?? 0) + stats[key];
  }
  totals.maxCombo = Math.max(totals.maxCombo ?? 0, stats.maxCombo);
  if (sprintTime !== null) {
    totals.sprints = (totals.sprints ?? 0) + 1;
    totals.bestSprint = totals.bestSprint ? Math.min(totals.bestSprint, sprintTime) : sprintTime;
  }
  return totals;
}

/** Cumul des stats de Capitale : on additionne, sauf les records (groupes réunis, plus belle fortune). */
function mergeCapitaleTotals(raw: string | null, stats: CapitaleStats): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  const sums = [
    "rentEarned",
    "rentPaid",
    "bought",
    "houses",
    "hotels",
    "trades",
    "jail",
    "doubles",
    "passGo",
    "auctionsWon",
    "bankrupted",
  ] as const;
  for (const key of sums) totals[key] = (totals[key] ?? 0) + stats[key];
  totals.monopolies = Math.max(totals.monopolies ?? 0, stats.monopolies);
  totals.bestWorth = Math.max(totals.bestWorth ?? 0, stats.netWorth);
  return totals;
}

/** Cumul des stats de Mèche : on additionne, sauf les records (plus long mot, mot le plus rapide). */
function mergeMecheTotals(raw: string | null, stats: MecheStats): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  for (const key of ["words", "letters", "passesEarned", "passesUsed", "booms"] as const) totals[key] = (totals[key] ?? 0) + stats[key];
  totals.longest = Math.max(totals.longest ?? 0, stats.longest);
  if (stats.fastest > 0) totals.fastest = totals.fastest ? Math.min(totals.fastest, stats.fastest) : stats.fastest;
  return totals;
}

/** Cumul des stats de Crampons : tout s'additionne, sauf le meilleur match */
function mergeCramponsTotals(raw: string | null, stats: CramponsRecordStats): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  for (const key of ["goals", "conceded", "shots", "onTarget", "passes", "passesOk", "myGoals"] as const)
    totals[key] = (totals[key] ?? 0) + stats[key];
  totals.bestGoals = Math.max(totals.bestGoals ?? 0, stats.myGoals);
  return totals;
}

/** Cumul des stats d'Escarmouche : tout s'additionne, sauf les records d'une partie */
function mergeEscarmoucheTotals(raw: string | null, stats: EscarmoucheRecordStats): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  for (const key of [
    "kills",
    "deaths",
    "assists",
    "headshots",
    "damage",
    "shots",
    "hits",
    "captures",
    "returns",
    "zone",
    "knives",
    "grenadeKills",
  ] as const)
    totals[key] = (totals[key] ?? 0) + stats[key];
  totals.bestKills = Math.max(totals.bestKills ?? 0, stats.kills);
  totals.bestStreak = Math.max(totals.bestStreak ?? 0, stats.best);
  return totals;
}

/** Cumul des stats de Culbute : tout s'additionne, sauf le meilleur combat */
function mergeCulbuteTotals(raw: string | null, stats: CulbuteRecordStats): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  for (const key of ["kos", "falls", "dealt", "taken", "items"] as const) totals[key] = (totals[key] ?? 0) + stats[key];
  totals.bestKos = Math.max(totals.bestKos ?? 0, stats.kos);
  return totals;
}

/** Cumul des stats du minigolf : tout s'additionne, sauf les records (meilleure partie par rapport au par, meilleur trou) */
function mergeMinigolfTotals(raw: string | null, stats: MinigolfRecordStats): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  for (const key of ["strokes", "holes", "aces", "under", "lost"] as const) totals[key] = (totals[key] ?? 0) + stats[key];
  if (stats.holes >= 9) totals.bestToPar = Math.min(totals.bestToPar ?? 99, stats.toPar);
  totals.bestHole = Math.min(totals.bestHole ?? 99, stats.best);
  return totals;
}

/** Cumul des stats du bowling : tout s'additionne, sauf les records (meilleure partie de dix frames, plus longue série) */
function mergeBowlingTotals(raw: string | null, stats: BowlingRecordStats): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  for (const key of ["strikes", "spares", "gutters", "splitsMade", "perfect", "seer"] as const)
    totals[key] = (totals[key] ?? 0) + stats[key];
  if (stats.full > 0) {
    totals.bestScore = Math.max(totals.bestScore ?? 0, stats.full);
    totals.games10 = (totals.games10 ?? 0) + 1;
    totals.pins10 = (totals.pins10 ?? 0) + stats.full;
  }
  totals.bestRun = Math.max(totals.bestRun ?? 0, stats.bestRun);
  return totals;
}

/** Cumul des stats de Toque ! : tout s'additionne (services, plats, feux, assiettes…), sauf le plus long enchaînement */
function mergeToqueTotals(raw: string | null, stats: ToqueRecordStats): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  for (const [key, value] of Object.entries(stats)) {
    if (typeof value !== "number" || key === "best" || key === "score" || key === "stars") continue;
    totals[key] = (totals[key] ?? 0) + value;
  }
  totals.best = Math.max(totals.best ?? 0, stats.best);
  totals.bestScore = Math.max(totals.bestScore ?? 0, stats.score);
  totals.stars = (totals.stars ?? 0) + stats.stars;
  if (stats.kitchen) totals[`k_${stats.kitchen}`] = (totals[`k_${stats.kitchen}`] ?? 0) + 1;
  return totals;
}

/** Cumul des stats de La Cour des Grands : tout s'additionne (les épreuves jouées comprises) */
function mergeCourTotals(raw: string | null, stats: CourRecordStats): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  for (const [key, value] of Object.entries(stats)) if (typeof value === "number") totals[key] = (totals[key] ?? 0) + value;
  return totals;
}

/** Cumul des stats du billard : tout s'additionne (les parties de chaque jeu comprises), sauf la plus longue série */
function mergeBillardTotals(raw: string | null, stats: BillardRecordStats): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  for (const key of [
    "shots",
    "pots",
    "fouls",
    "banks",
    "racks",
    "breakRuns",
    "nineBreak",
    "threeRails",
    "blacks",
    "huit",
    "neuf",
    "killer",
    "carambole",
  ] as const)
    totals[key] = (totals[key] ?? 0) + stats[key];
  totals.bestRun = Math.max(totals.bestRun ?? 0, stats.bestRun);
  return totals;
}

/** Cumul des stats de Bolides : on additionne, sauf les records (meilleur tour, course la plus rapide par circuit). */
function mergeBolidesTotals(raw: string | null, stats: BolidesRecordStats, track: TrackId, laps: number): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  for (const key of ["boxes", "itemsUsed", "hitsGiven", "hitsTaken", "turbos", "walls"] as const)
    totals[key] = (totals[key] ?? 0) + stats[key];
  // Les records par circuit : le meilleur tour, et la meilleure course en trois tours
  if (stats.bestLap > 0) {
    const key = `lap_${track}`;
    totals[key] = totals[key] ? Math.min(totals[key], stats.bestLap) : stats.bestLap;
  }
  if (stats.time > 0 && laps === 3) {
    const key = `race_${track}`;
    totals[key] = totals[key] ? Math.min(totals[key], stats.time) : stats.time;
  }
  return totals;
}

/** Cumul des stats de bataille navale : on additionne tout, sauf les records qu'on garde au maximum. */
function mergeNavalTotals(raw: string | null, stats: NavalRecordStats): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    totals = {};
  }
  for (const key of ["shots", "hits", "sunk", "lost", "weapons"] as const) totals[key] = (totals[key] ?? 0) + stats[key];
  totals.bestStreak = Math.max(totals.bestStreak ?? 0, stats.bestStreak);
  return totals;
}

/** Enregistre une partie terminee ; renvoie les succes nouvellement debloques et le nouvel Elo de chaque joueur. */
export async function recordGame(db: D1Database, rec: GameRecord): Promise<{ unlocked: Record<string, string[]>; elo: EloResults }> {
  const gameId = randomId(10);
  const humans = rec.players.filter((p) => p.userId);
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        "INSERT INTO games (id, game, variant, room_code, settings, started_at, ended_at, rounds, player_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        gameId,
        rec.game,
        rec.game === "uno" ? rec.settings.variant : rec.mode,
        rec.roomCode,
        JSON.stringify(rec.settings),
        rec.startedAt,
        rec.endedAt,
        rec.rounds,
        rec.players.length,
      ),
    ...rec.players.map((p) =>
      db
        .prepare("INSERT INTO game_players (game_id, seat, user_id, name, is_bot, rank, score, stats) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(gameId, p.seat, p.userId, p.name, p.isBot ? 1 : 0, p.rank, p.score, JSON.stringify(p.stats)),
    ),
  ];
  if (humans.length === 0) {
    await db.batch(statements);
    return { unlocked: {}, elo: {} };
  }

  // Etat actuel des joueurs humains
  const placeholders = humans.map(() => "?").join(",");
  const { results: statRows } = await db
    .prepare(`SELECT * FROM user_stats WHERE game = ? AND user_id IN (${placeholders})`)
    .bind(rec.game, ...humans.map((h) => h.userId))
    .all<{
      user_id: string;
      played: number;
      won: number;
      points: number;
      elo: number;
      streak: number;
      best_streak: number;
      totals: string;
    }>();
  const { results: achRows } = await db
    .prepare(`SELECT user_id, achievement FROM achievements WHERE user_id IN (${placeholders})`)
    .bind(...humans.map((h) => h.userId))
    .all<{ user_id: string; achievement: string }>();
  const byUser = new Map(statRows.map((r) => [r.user_id, r]));
  const owned = new Set(achRows.map((r) => `${r.user_id}:${r.achievement}`));

  // Elo : tout le monde avec son niveau d'avant la partie, les bots à leur niveau fixe
  const botLevel = rec.game === "uno" ? undefined : rec.game === "crampons" ? String(rec.settings.level) : rec.settings.botLevel;
  const ratingOf = (p: GameRecordPlayer) => (p.userId ? (byUser.get(p.userId)?.elo ?? ELO_START) : botElo(rec.game, botLevel));
  const deltas = eloChanges(
    rec.players.map((p) => ({
      id: p.userId ?? `bot-${p.seat}`,
      rating: ratingOf(p),
      rank: p.rank,
      team: p.team ?? null,
      isBot: !p.userId,
      played: p.userId ? (byUser.get(p.userId)?.played ?? 0) : 0,
    })),
  );
  const elo: EloResults = {};

  const now = Date.now();
  const unlocked: Record<string, string[]> = {};
  for (const p of humans) {
    const prev = byUser.get(p.userId!);
    // Le temps qu'il a joué : de son arrivée (le départ, ou plus tard s'il a rejoint en cours) à la fin
    const playedMs = Math.max(0, rec.endedAt - Math.max(rec.startedAt, p.joinedAt ?? rec.startedAt));
    // Une égalité générale (tout le monde premier) n'est la victoire de personne ; un joueur parti ne touche rien de ce que
    // le bot a gagné pour lui (il garde ses pertes d'Elo) ; les points suivent le temps joué
    let credit = gameCredit(rec.players, p, deltas[p.userId!] ?? 0, playedMs);
    // Toque ! en brigade : pas d'adversaire ; les étoiles du service font le résultat (dix par étoile) et la « victoire »
    if (rec.game === "toque" && rec.coopStars !== undefined) {
      const stars = Math.max(0, Math.min(3, Math.round(rec.coopStars)));
      credit = p.absent
        ? { won: false, points: 0, eloDelta: 0, achievements: false }
        : { won: stars >= 1, points: timedPoints(stars * 10, playedMs), eloDelta: 0, achievements: true };
    }
    const won = credit.won;
    const played = (prev?.played ?? 0) + 1;
    const streak = won ? (prev?.streak ?? 0) + 1 : 0;
    let totals: object;
    let earnedIds: string[];
    if (rec.game === "uno") {
      const stats = p.stats as PlayerStats;
      const t = parseTotals(prev?.totals ?? null);
      for (const k of SUM_KEYS) t[k] += stats[k];
      for (const k of MAX_KEYS) t[k] = Math.max(t[k], stats[k]);
      t.eliminated += p.eliminated ? 1 : 0;
      t.points += p.score;
      totals = t;
      earnedIds = earnedAchievements({
        won,
        players: rec.players.length,
        variant: rec.settings.variant,
        eliminated: p.eliminated,
        stats,
        played,
        streak,
      });
    } else if (rec.game === "bricks") {
      const stats = p.stats as BricksStats;
      totals = mergeBricksTotals(prev?.totals ?? null, stats, null);
      earnedIds = earnedBricksAchievements({ won, mode: rec.mode, stats, played });
    } else if (rec.game === "capitale") {
      const stats = p.stats as CapitaleStats;
      totals = mergeCapitaleTotals(prev?.totals ?? null, stats);
      earnedIds = earnedCapitaleAchievements({ won, played, bankrupt: p.eliminated, stats });
    } else if (rec.game === "meche") {
      const stats = p.stats as MecheStats;
      totals = mergeMecheTotals(prev?.totals ?? null, stats);
      earnedIds = earnedMecheAchievements({ won, played, lives: rec.settings.lives, stats });
    } else if (rec.game === "crampons") {
      const stats = p.stats as CramponsRecordStats;
      totals = mergeCramponsTotals(prev?.totals ?? null, stats);
      earnedIds = earnedCramponsAchievements({ won, played, stats });
    } else if (rec.game === "culbute") {
      const stats = p.stats as CulbuteRecordStats;
      totals = mergeCulbuteTotals(prev?.totals ?? null, stats);
      earnedIds = earnedCulbuteAchievements({ won, played, mode: rec.settings.mode, stocks: rec.settings.stocks, stats });
    } else if (rec.game === "minigolf") {
      const stats = p.stats as MinigolfRecordStats;
      totals = mergeMinigolfTotals(prev?.totals ?? null, stats);
      earnedIds = earnedMinigolfAchievements({ won, played, stats });
    } else if (rec.game === "bowling") {
      const stats = p.stats as BowlingRecordStats;
      totals = mergeBowlingTotals(prev?.totals ?? null, stats);
      earnedIds = earnedBowlingAchievements({ won, played, stats });
    } else if (rec.game === "billard") {
      const stats = p.stats as BillardRecordStats;
      const merged = mergeBillardTotals(prev?.totals ?? null, stats);
      totals = merged;
      earnedIds = earnedBillardAchievements({ won, played, stats, totals: merged });
    } else if (rec.game === "toque") {
      const stats = p.stats as ToqueRecordStats;
      const merged = mergeToqueTotals(prev?.totals ?? null, stats);
      totals = merged;
      earnedIds = earnedToqueAchievements({ won, played, duel: rec.mode === "duel", stats, totals: merged });
    } else if (rec.game === "cour") {
      const stats = p.stats as CourRecordStats;
      const merged = mergeCourTotals(prev?.totals ?? null, stats);
      totals = merged;
      earnedIds = earnedCourAchievements({ won, played, stats, totals: merged });
    } else if (rec.game === "escarmouche") {
      const stats = p.stats as EscarmoucheRecordStats;
      totals = mergeEscarmoucheTotals(prev?.totals ?? null, stats);
      earnedIds = earnedEscarmoucheAchievements({ won, played, mode: rec.mode, stats });
    } else if (rec.game === "bolides") {
      const stats = p.stats as BolidesRecordStats;
      totals = mergeBolidesTotals(prev?.totals ?? null, stats, rec.mode, rec.settings.laps);
      earnedIds = earnedBolidesAchievements({ won, played, items: rec.settings.items, stats });
    } else {
      const stats = p.stats as NavalRecordStats;
      totals = mergeNavalTotals(prev?.totals ?? null, stats);
      earnedIds = earnedNavalAchievements({ won, mode: rec.mode, afloat: stats.afloat, out: p.eliminated, stats, played });
    }
    const delta = credit.eloDelta;
    elo[p.userId!] = { elo: ratingOf(p) + delta, delta, points: credit.points, minutes: Math.floor(playedMs / 60_000) };
    statements.push(
      db
        .prepare(
          `INSERT INTO user_stats (user_id, game, played, won, points, streak, best_streak, totals, updated_at, elo)
           VALUES (?1, ?9, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?10)
           ON CONFLICT(user_id, game) DO UPDATE SET played = ?2, won = ?3, points = ?4, streak = ?5, best_streak = ?6, totals = ?7, updated_at = ?8, elo = ?10`,
        )
        .bind(
          p.userId,
          played,
          (prev?.won ?? 0) + (won ? 1 : 0),
          (prev?.points ?? 0) + credit.points,
          streak,
          Math.max(prev?.best_streak ?? 0, streak),
          JSON.stringify(totals),
          now,
          rec.game,
          elo[p.userId!]!.elo,
        ),
    );
    const earned = credit.achievements ? earnedIds.filter((id) => !owned.has(`${p.userId}:${id}`)) : [];
    if (earned.length > 0) {
      unlocked[p.userId!] = earned;
      for (const id of earned) {
        statements.push(
          db.prepare("INSERT OR IGNORE INTO achievements (user_id, achievement, unlocked_at) VALUES (?, ?, ?)").bind(p.userId, id, now),
        );
      }
    }
  }
  await db.batch(statements);
  // Ce que la partie a rapporté à chacun, pour son historique : à part, pour que la partie reste enregistrée même sans la
  // migration 0016
  try {
    await db.batch(
      humans.map((p) =>
        db.prepare("UPDATE game_players SET points = ? WHERE game_id = ? AND seat = ?").bind(elo[p.userId!]!.points, gameId, p.seat),
      ),
    );
  } catch (err) {
    console.error("Points de la partie non notés dans l'historique", err);
  }
  // La série de chacun : à part, pour que la partie reste enregistrée même si ça échoue
  try {
    await recordPlayDays(db, { game: rec.game, startedAt: rec.startedAt, endedAt: rec.endedAt, players: humans });
  } catch (err) {
    console.error("Série : jours de jeu non notés", err);
  }
  return { unlocked, elo };
}

/**
 * Solo 40 lignes : ni points ni Elo, seulement le record et les stats de pose.
 * Un essai raté (pile qui déborde) compte ses stats mais pas de temps.
 */
export async function recordSprint(
  db: D1Database,
  userId: string,
  time: number | null,
  stats: BricksStats,
): Promise<{ unlocked: Record<string, string[]> }> {
  const now = Date.now();
  const prev = await db
    .prepare("SELECT played, totals FROM user_stats WHERE user_id = ? AND game = 'bricks'")
    .bind(userId)
    .first<{ played: number; totals: string }>();
  const totals = mergeBricksTotals(prev?.totals ?? null, stats, time);
  const { results: owned } = await db
    .prepare("SELECT achievement FROM achievements WHERE user_id = ?")
    .bind(userId)
    .all<{ achievement: string }>();
  const have = new Set(owned.map((r) => r.achievement));
  const earned = earnedBricksAchievements({ won: false, mode: "sprint", stats, played: prev?.played ?? 0, sprintTime: time }).filter(
    (id) => !have.has(id),
  );
  await db.batch([
    db
      .prepare(
        `INSERT INTO user_stats (user_id, game, played, won, points, streak, best_streak, totals, updated_at)
         VALUES (?1, 'bricks', 0, 0, 0, 0, 0, ?2, ?3)
         ON CONFLICT(user_id, game) DO UPDATE SET totals = ?2, updated_at = ?3`,
      )
      .bind(userId, JSON.stringify(totals), now),
    ...earned.map((id) =>
      db.prepare("INSERT OR IGNORE INTO achievements (user_id, achievement, unlocked_at) VALUES (?, ?, ?)").bind(userId, id, now),
    ),
  ]);
  return { unlocked: earned.length > 0 ? { [userId]: earned } : {} };
}

// ---------------------------------------------------------------------------
// Tournées
// ---------------------------------------------------------------------------

export interface TourRecordPlayer {
  /** null pour un bot de la tournée : il a sa ligne sur la feuille, mais ni stats ni succès */
  userId: string | null;
  name: string;
  /** Place finale ; en équipes, 1 pour l'équipe gagnante (ou pour tous en cas d'égalité) */
  rank: number;
  points: number;
  wins: number;
  team: 0 | 1 | null;
  lines: TourGameLine[];
  titles: string[];
}

export interface TourRecord {
  code: string;
  startedAt: number;
  endedAt: number;
  settings: TourSettings;
  /** Jeu par jeu ; les règles jouées (id de variante), absentes des tournées d'avant le choix des règles */
  games: { game: GameId; variant?: string; results: TourGameResult[] }[];
  winnerTeam: 0 | 1 | null;
  players: TourRecordPlayer[];
}

/** Enregistre une tournée terminée : son résumé, la place de chacun, les stats et succès de tournée. */
export async function recordTour(db: D1Database, rec: TourRecord): Promise<{ unlocked: Record<string, string[]> }> {
  const tourId = randomId(10);
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        "INSERT INTO tours (id, room_code, settings, games, started_at, ended_at, player_count, winner_team) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        tourId,
        rec.code,
        JSON.stringify(rec.settings),
        JSON.stringify(rec.games),
        rec.startedAt,
        rec.endedAt,
        rec.players.length,
        rec.winnerTeam,
      ),
    ...rec.players.map((p) =>
      db
        .prepare(
          "INSERT OR IGNORE INTO tour_players (tour_id, user_id, name, rank, points, wins, team, titles, is_bot) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(tourId, p.userId, p.name, p.rank, p.points, p.wins, p.team, JSON.stringify(p.titles), p.userId === null ? 1 : 0),
    ),
  ];
  const humans = rec.players.filter((p): p is TourRecordPlayer & { userId: string } => p.userId !== null);
  if (humans.length === 0) {
    await db.batch(statements);
    return { unlocked: {} };
  }
  const placeholders = humans.map(() => "?").join(",");
  const ids = humans.map((p) => p.userId);
  const { results: statRows } = await db
    .prepare(
      `SELECT user_id, played, won, points, streak, best_streak, totals FROM user_stats WHERE game = 'tour' AND user_id IN (${placeholders})`,
    )
    .bind(...ids)
    .all<{ user_id: string; played: number; won: number; points: number; streak: number; best_streak: number; totals: string }>();
  const { results: achRows } = await db
    .prepare(`SELECT user_id, achievement FROM achievements WHERE user_id IN (${placeholders})`)
    .bind(...ids)
    .all<{ user_id: string; achievement: string }>();
  const byUser = new Map(statRows.map((r) => [r.user_id, r]));
  const owned = new Set(achRows.map((r) => `${r.user_id}:${r.achievement}`));
  const now = Date.now();
  const unlocked: Record<string, string[]> = {};
  for (const p of humans) {
    const prev = byUser.get(p.userId);
    // Deux équipes à égalité : la tournée n'est gagnée par personne
    const won = wonGame(rec.players, p);
    const played = (prev?.played ?? 0) + 1;
    const streak = won ? (prev?.streak ?? 0) + 1 : 0;
    let totals: Record<string, number> = {};
    try {
      totals = prev ? (JSON.parse(prev.totals) as Record<string, number>) : {};
    } catch {
      totals = {};
    }
    totals.games = (totals.games ?? 0) + p.lines.length;
    totals.gameWins = (totals.gameWins ?? 0) + p.wins;
    totals.podiums = (totals.podiums ?? 0) + (p.rank <= 3 ? 1 : 0);
    totals.titles = (totals.titles ?? 0) + p.titles.length;
    totals.bestPoints = Math.max(totals.bestPoints ?? 0, p.points);
    statements.push(
      db
        .prepare(
          `INSERT INTO user_stats (user_id, game, played, won, points, streak, best_streak, totals, updated_at)
           VALUES (?1, 'tour', ?2, ?3, ?4, ?5, ?6, ?7, ?8)
           ON CONFLICT(user_id, game) DO UPDATE SET played = ?2, won = ?3, points = ?4, streak = ?5, best_streak = ?6, totals = ?7, updated_at = ?8`,
        )
        .bind(
          p.userId,
          played,
          (prev?.won ?? 0) + (won ? 1 : 0),
          (prev?.points ?? 0) + p.points,
          streak,
          Math.max(prev?.best_streak ?? 0, streak),
          JSON.stringify(totals),
          now,
        ),
    );
    const earned = earnedTourAchievements({
      won,
      players: rec.players.length,
      games: p.lines.length,
      tourGames: rec.games.length,
      wins: p.wins,
      titles: p.titles.length,
      played,
    }).filter((id) => !owned.has(`${p.userId}:${id}`));
    if (earned.length > 0) {
      unlocked[p.userId] = earned;
      for (const id of earned) {
        statements.push(
          db.prepare("INSERT OR IGNORE INTO achievements (user_id, achievement, unlocked_at) VALUES (?, ?, ?)").bind(p.userId, id, now),
        );
      }
    }
  }
  await db.batch(statements);
  return { unlocked };
}

export interface TourSheet {
  id: string;
  code: string;
  startedAt: number;
  endedAt: number;
  settings: TourSettings;
  /** Jeu par jeu ; les règles jouées (id de variante), absentes des tournées d'avant le choix des règles */
  games: { game: GameId; variant?: string; results: TourGameResult[] }[];
  winnerTeam: 0 | 1 | null;
  players: {
    userId: string | null;
    name: string;
    rank: number;
    points: number;
    wins: number;
    team: 0 | 1 | null;
    titles: string[];
    bot: boolean;
  }[];
}

/** La feuille d'une tournée terminée */
export async function tourSheet(db: D1Database, id: string): Promise<TourSheet | null> {
  const tour = await db
    .prepare("SELECT id, room_code, settings, games, started_at, ended_at, winner_team FROM tours WHERE id = ?")
    .bind(id)
    .first<{
      id: string;
      room_code: string;
      settings: string;
      games: string;
      started_at: number;
      ended_at: number;
      winner_team: number | null;
    }>();
  if (!tour) return null;
  const { results } = await db
    .prepare(
      "SELECT user_id, name, rank, points, wins, team, titles, is_bot FROM tour_players WHERE tour_id = ? ORDER BY rank, points DESC",
    )
    .bind(id)
    .all<{
      user_id: string | null;
      name: string;
      rank: number;
      points: number;
      wins: number;
      team: number | null;
      titles: string;
      is_bot: number;
    }>();
  const parse = <T>(raw: string, fallback: T): T => {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };
  return {
    id: tour.id,
    code: tour.room_code,
    startedAt: tour.started_at,
    endedAt: tour.ended_at,
    settings: parse<TourSettings>(tour.settings, {} as TourSettings),
    games: parse<TourSheet["games"]>(tour.games, []),
    winnerTeam: tour.winner_team === 0 || tour.winner_team === 1 ? tour.winner_team : null,
    players: results.map((r) => ({
      userId: r.user_id,
      name: r.name,
      rank: r.rank,
      points: r.points,
      wins: r.wins,
      team: r.team === 0 || r.team === 1 ? r.team : null,
      titles: parse<string[]>(r.titles, []),
      bot: r.is_bot === 1,
    })),
  };
}

interface StatsRow {
  game: TableGame;
  played: number;
  won: number;
  points: number;
  elo: number;
  streak: number;
  best_streak: number;
  totals: string;
}

function statsSummary(row: StatsRow | undefined) {
  return {
    played: row?.played ?? 0,
    won: row?.won ?? 0,
    points: row?.points ?? 0,
    elo: row?.elo ?? ELO_START,
    streak: row?.streak ?? 0,
    bestStreak: row?.best_streak ?? 0,
  };
}

/**
 * Les dernières parties d'un joueur, avec ce que chacune lui a rapporté (null pour une partie d'avant la migration 0016,
 * ou si la migration manque : l'historique les recalcule avec l'ancien barème)
 */
async function recentGames(db: D1Database, userId: string) {
  const query = (withPoints: boolean) =>
    db
      .prepare(
        `SELECT g.id, g.game, g.variant, g.ended_at, g.player_count, gp.rank, gp.score, ${withPoints ? "gp.points" : "NULL AS points"},
           (SELECT json_group_array(json_object('name', p2.name, 'rank', p2.rank, 'bot', p2.is_bot))
              FROM game_players p2 WHERE p2.game_id = g.id) AS players
         FROM game_players gp JOIN games g ON g.id = gp.game_id
         WHERE gp.user_id = ? ORDER BY g.ended_at DESC LIMIT 12`,
      )
      .bind(userId)
      .all<{
        id: string;
        game: GameId;
        variant: string;
        ended_at: number;
        player_count: number;
        rank: number;
        score: number;
        points: number | null;
        players: string;
      }>();
  try {
    return await query(true);
  } catch {
    return await query(false);
  }
}

export async function userProfile(db: D1Database, user: UserRow) {
  const album = await albumSummary(db, user.id);
  const [statRows, achievements, recent, tours] = await Promise.all([
    db
      .prepare("SELECT game, played, won, points, elo, streak, best_streak, totals FROM user_stats WHERE user_id = ?")
      .bind(user.id)
      .all<StatsRow>(),
    db.prepare("SELECT achievement, unlocked_at FROM achievements WHERE user_id = ? ORDER BY unlocked_at DESC").bind(user.id).all<{
      achievement: string;
      unlocked_at: number;
    }>(),
    recentGames(db, user.id),
    db
      .prepare(
        `SELECT t.id, t.ended_at, t.player_count, json_array_length(t.games) AS game_count, tp.rank, tp.points, tp.wins
         FROM tour_players tp JOIN tours t ON t.id = tp.tour_id
         WHERE tp.user_id = ? ORDER BY t.ended_at DESC LIMIT 8`,
      )
      .bind(user.id)
      .all<{ id: string; ended_at: number; player_count: number; game_count: number; rank: number; points: number; wins: number }>(),
  ]);
  const uno = statRows.results.find((r) => r.game === "uno");
  const tour = statRows.results.find((r) => r.game === "tour");
  const naval = statRows.results.find((r) => r.game === "naval");
  const bricks = statRows.results.find((r) => r.game === "bricks");
  const capitale = statRows.results.find((r) => r.game === "capitale");
  const meche = statRows.results.find((r) => r.game === "meche");
  const bolides = statRows.results.find((r) => r.game === "bolides");
  const crampons = statRows.results.find((r) => r.game === "crampons");
  const culbute = statRows.results.find((r) => r.game === "culbute");
  const escarmouche = statRows.results.find((r) => r.game === "escarmouche");
  const minigolf = statRows.results.find((r) => r.game === "minigolf");
  const bowling = statRows.results.find((r) => r.game === "bowling");
  const billard = statRows.results.find((r) => r.game === "billard");
  const cour = statRows.results.find((r) => r.game === "cour");
  const toque = statRows.results.find((r) => r.game === "toque");
  const totalsOf = (row: StatsRow | undefined): Record<string, number> => {
    try {
      return row ? (JSON.parse(row.totals) as Record<string, number>) : {};
    } catch {
      return {};
    }
  };
  return {
    user: toPublic(user),
    memberSince: user.created_at,
    stats: { ...statsSummary(uno), totals: parseTotals(uno?.totals ?? null) },
    naval: { ...statsSummary(naval), totals: totalsOf(naval) },
    bricks: { ...statsSummary(bricks), totals: totalsOf(bricks) },
    capitale: { ...statsSummary(capitale), totals: totalsOf(capitale) },
    meche: { ...statsSummary(meche), totals: totalsOf(meche) },
    bolides: { ...statsSummary(bolides), totals: totalsOf(bolides) },
    crampons: { ...statsSummary(crampons), totals: totalsOf(crampons) },
    culbute: { ...statsSummary(culbute), totals: totalsOf(culbute) },
    escarmouche: { ...statsSummary(escarmouche), totals: totalsOf(escarmouche) },
    minigolf: { ...statsSummary(minigolf), totals: totalsOf(minigolf) },
    bowling: { ...statsSummary(bowling), totals: totalsOf(bowling) },
    billard: { ...statsSummary(billard), totals: totalsOf(billard) },
    cour: { ...statsSummary(cour), totals: totalsOf(cour) },
    toque: { ...statsSummary(toque), totals: totalsOf(toque) },
    tour: { ...statsSummary(tour), totals: totalsOf(tour) },
    tours: tours.results.map((t) => ({
      id: t.id,
      endedAt: t.ended_at,
      players: t.player_count,
      games: t.game_count,
      rank: t.rank,
      points: t.points,
      wins: t.wins,
    })),
    album,
    achievements: achievements.results.map((a) => ({ id: a.achievement, at: a.unlocked_at })),
    recent: recent.results.map((r) => ({
      id: r.id,
      game: r.game,
      variant: r.variant,
      endedAt: r.ended_at,
      players: r.player_count,
      rank: r.rank,
      score: r.score,
      points: r.points,
      table: (JSON.parse(r.players) as { name: string; rank: number; bot: number }[])
        .sort((a, b) => a.rank - b.rank)
        .map((p) => ({ name: p.name, rank: p.rank, bot: p.bot === 1 })),
    })),
  };
}

/** Une ligne du classement, avec ce qui la départage (deux lignes aux mêmes valeurs partagent la même place) */
interface BoardRow {
  id: string;
  pseudo: string;
  avatar: string;
  photo_version: number;
  is_admin: number;
  played: number;
  won: number;
  points: number;
  elo: number;
  best_streak: number;
  best_sprint: number | null;
}

export async function leaderboard(
  db: D1Database,
  scope: "all" | "friends",
  me: string,
  game: TableGame | "all",
  sort: "points" | "elo" | "sprint" = "points",
  /** Pour « Tous les jeux » : les jeux qui comptent (ceux ouverts au joueur qui regarde) */
  games: readonly GameId[] = [],
) {
  const friendFilter =
    scope === "friends"
      ? `AND (s.user_id = ?1 OR s.user_id IN (SELECT CASE WHEN user_a = ?1 THEN user_b ELSE user_a END FROM friendships
           WHERE (user_a = ?1 OR user_b = ?1) AND status = 'accepted'))`
      : "";
  let rows: BoardRow[];
  if (game === "all") {
    // Tous les jeux : les points de chaque jeu additionnés (ils ne baissent jamais), sans la tournée, déjà comptée jeu par jeu
    const list = games.filter((g) => /^[a-z]+$/.test(g));
    if (list.length === 0) return [];
    const statement = db.prepare(
      `SELECT u.id, u.pseudo, u.avatar, u.photo_version, u.is_admin, SUM(s.played) AS played, SUM(s.won) AS won,
                SUM(s.points) AS points, 0 AS elo, 0 AS best_streak, NULL AS best_sprint
         FROM user_stats s JOIN users u ON u.id = s.user_id
         WHERE s.game IN (${list.map((g) => `'${g}'`).join(",")}) AND u.pseudo IS NOT NULL AND u.banned_at IS NULL ${friendFilter}
         GROUP BY u.id HAVING SUM(s.played) > 0
         ORDER BY points DESC, won DESC, played ASC LIMIT 100`,
    );
    // ?1 (le joueur qui regarde) ne sert qu'entre amis : D1 refuse un paramètre lié que la requête n'utilise pas
    rows = (await (scope === "friends" ? statement.bind(me) : statement).all<BoardRow>()).results;
  } else {
    const statement = db.prepare(
      `SELECT u.id, u.pseudo, u.avatar, u.photo_version, u.is_admin, s.played, s.won, s.points, s.elo, s.best_streak,
              json_extract(s.totals, '$.bestSprint') AS best_sprint
       FROM user_stats s JOIN users u ON u.id = s.user_id
       WHERE s.game = ?2 AND u.pseudo IS NOT NULL AND u.banned_at IS NULL
         AND ${sort === "sprint" ? "json_extract(s.totals, '$.bestSprint') IS NOT NULL" : "s.played > 0"} ${friendFilter}
       ORDER BY ${
         game === "tour"
           ? "s.won DESC, s.points DESC"
           : sort === "sprint"
             ? "best_sprint ASC"
             : sort === "elo"
               ? "s.elo DESC, s.points DESC, s.won DESC"
               : "s.points DESC, s.elo DESC, s.won DESC"
       }, s.played ASC LIMIT 100`,
    );
    rows = (await statement.bind(me, game).all<BoardRow>()).results;
  }
  // Les ex aequo : exactement les mêmes chiffres dans ce qui sert à classer
  const key = (r: BoardRow) =>
    game === "tour" || game === "all"
      ? `${r.won}:${r.points}:${r.played}`
      : sort === "sprint"
        ? `${r.best_sprint}`
        : `${r.points}:${r.elo}:${r.won}:${r.played}`;
  const ranks = sharedRanks(rows, key);
  return rows.map((r, i) => ({
    rank: ranks[i]!,
    user: toPublic(r),
    played: r.played,
    won: r.won,
    points: r.points,
    elo: r.elo,
    bestSprint: r.best_sprint,
    bestStreak: r.best_streak,
  }));
}
