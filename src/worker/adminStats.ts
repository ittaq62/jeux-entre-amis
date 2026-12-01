// Les requêtes des statistiques de la page Admin. Elles rendent des comptes par heure (instant / 3 600 000) ;
// src/shared/adminStats.ts les range en jours et en heures de Paris.

import {
  averageSeconds,
  statsSince,
  STATS_DAYS,
  summarizeActivity,
  type AdminStats,
  type HourRow,
  type StatsGame,
  type UserHourRow,
} from "../shared/adminStats.ts";
import type { TableGame } from "../shared/protocol.ts";
import { playStats } from "./admin.ts";
import { toPublic } from "./users.ts";
import type { UserRow } from "./auth.ts";

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

/** Tout sauf « en ce moment », que le Worker tient du hub */
export async function adminStats(db: D1Database, now = Date.now()): Promise<Omit<AdminStats, "now">> {
  const since = statsSince(now);
  const monthStart = now - STATS_DAYS * DAY_MS;
  const [userHours, gameHours, signupHours, perGame, playersPerGame, seen, day1, day7, play] = await Promise.all([
    db
      .prepare(
        `SELECT p.user_id AS user, CAST(g.ended_at / ?2 AS INTEGER) AS hour, COUNT(*) AS n, SUM(p.rank = 1) AS won
         FROM games g JOIN game_players p ON p.game_id = g.id
         WHERE g.ended_at >= ?1 AND p.user_id IS NOT NULL AND p.is_bot = 0
         GROUP BY p.user_id, hour`,
      )
      .bind(since, HOUR_MS)
      .all<UserHourRow>(),
    db
      .prepare(`SELECT CAST(ended_at / ?2 AS INTEGER) AS hour, COUNT(*) AS n FROM games WHERE ended_at >= ?1 GROUP BY hour`)
      .bind(since, HOUR_MS)
      .all<HourRow>(),
    db
      .prepare(
        `SELECT CAST(created_at / ?2 AS INTEGER) AS hour, COUNT(*) AS n FROM users
         WHERE created_at >= ?1 AND pseudo IS NOT NULL GROUP BY hour`,
      )
      .bind(since, HOUR_MS)
      .all<HourRow>(),
    db
      .prepare(
        `SELECT g.game AS game, COUNT(*) AS games, AVG(g.ended_at - g.started_at) AS duration,
           AVG((SELECT COUNT(*) FROM game_players p WHERE p.game_id = g.id AND p.is_bot = 0)) AS humans
         FROM games g WHERE g.ended_at >= ?1 GROUP BY g.game`,
      )
      .bind(monthStart)
      .all<{ game: TableGame; games: number; duration: number | null; humans: number | null }>(),
    db
      .prepare(
        `SELECT g.game AS game, COUNT(DISTINCT p.user_id) AS players
         FROM games g JOIN game_players p ON p.game_id = g.id
         WHERE g.ended_at >= ?1 AND p.user_id IS NOT NULL AND p.is_bot = 0 GROUP BY g.game`,
      )
      .bind(monthStart)
      .all<{ game: TableGame; players: number }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS accounts, SUM(last_seen_at >= ?1) AS day, SUM(last_seen_at >= ?2) AS week, SUM(last_seen_at >= ?3) AS month
         FROM users WHERE pseudo IS NOT NULL`,
      )
      .bind(now - DAY_MS, now - 7 * DAY_MS, monthStart)
      .first<{ accounts: number; day: number | null; week: number | null; month: number | null }>(),
    retention(db, now, 1),
    retention(db, now, 7),
    playStats(db, now),
  ]);

  const activity = summarizeActivity({ now, userHours: userHours.results, gameHours: gameHours.results, signupHours: signupHours.results });

  const distinct = new Map(playersPerGame.results.map((r) => [r.game, r.players]));
  const games: StatsGame[] = perGame.results
    .map((r) => ({
      game: r.game,
      games: r.games,
      players: distinct.get(r.game) ?? 0,
      avgSeconds: Math.round((r.duration ?? 0) / 1000),
      avgHumans: Math.round((r.humans ?? 0) * 10) / 10,
    }))
    .sort((a, b) => b.games - a.games);

  // La fiche des plus assidus : un seul aller-retour, la liste des ids passée en JSON
  const ids = activity.top.map((t) => t.id);
  const rows = ids.length
    ? (
        await db
          .prepare("SELECT id, pseudo, avatar, photo_version, is_admin FROM users WHERE id IN (SELECT value FROM json_each(?))")
          .bind(JSON.stringify(ids))
          .all<Pick<UserRow, "id" | "pseudo" | "avatar" | "photo_version" | "is_admin">>()
      ).results
    : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const top = activity.top.flatMap((t) => {
    const row = byId.get(t.id);
    return row && row.pseudo ? [{ user: toPublic(row), games: t.games, won: t.won }] : [];
  });

  return {
    days: activity.days,
    hours: activity.hours,
    games,
    play,
    seen: { accounts: seen?.accounts ?? 0, day: seen?.day ?? 0, week: seen?.week ?? 0, month: seen?.month ?? 0 },
    players: activity.players,
    gamesWeek: activity.gamesWeek,
    signupsWeek: activity.signupsWeek,
    day1,
    day7,
    avgSeconds: averageSeconds(games),
    gamesPerPlayer: activity.gamesPerPlayer,
    top,
  };
}

/**
 * Parmi les comptes créés entre `days` et `days + 30` jours avant maintenant (tous ont eu le temps de revenir), ceux
 * qu'on a revus au moins `days` jours après leur inscription
 */
async function retention(db: D1Database, now: number, days: number) {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS cohort, SUM(last_seen_at >= created_at + ?3) AS back FROM users
       WHERE pseudo IS NOT NULL AND created_at >= ?1 AND created_at < ?2`,
    )
    .bind(now - (days + STATS_DAYS) * DAY_MS, now - days * DAY_MS, days * DAY_MS)
    .first<{ cohort: number; back: number | null }>();
  return { cohort: row?.cohort ?? 0, back: row?.back ?? 0 };
}
