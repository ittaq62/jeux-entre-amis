import type { UserFilter } from "../shared/admin.ts";
import type { AdminGame, AdminUser, GameId } from "../shared/protocol.ts";
import { playSince, summarizePlay, type AdminPlay, type PlayRow } from "../shared/adminPlay.ts";
import type { UserRow } from "./auth.ts";
import { toPublic } from "./users.ts";

const DAY = 24 * 3600_000;

interface AdminUserRow extends UserRow {
  played: number | null;
  won: number | null;
  points: number | null;
}

// Ses parties, victoires et points de tous les jeux (la fiche ne comptait que le UNO) ; la tournée a sa propre ligne, qui
// recompterait des parties déjà comptées jeu par jeu
const USER_SELECT = `SELECT u.*,
    (SELECT SUM(played) FROM user_stats WHERE user_id = u.id AND game <> 'tour') AS played,
    (SELECT SUM(won) FROM user_stats WHERE user_id = u.id AND game <> 'tour') AS won,
    (SELECT SUM(points) FROM user_stats WHERE user_id = u.id AND game <> 'tour') AS points
  FROM users u`;

function toAdminUser(r: AdminUserRow, online: Set<string>): AdminUser {
  return {
    user: toPublic(r),
    pending: r.pseudo === null,
    email: r.email,
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
    played: r.played ?? 0,
    won: r.won ?? 0,
    points: r.points ?? 0,
    banned: r.banned_at ? { at: r.banned_at, reason: r.ban_reason } : null,
    online: online.has(r.id),
  };
}

export async function siteCounts(db: D1Database) {
  const now = Date.now();
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM users WHERE pseudo IS NOT NULL) AS accounts,
         (SELECT COUNT(*) FROM users WHERE pseudo IS NOT NULL AND created_at > ?1) AS newThisWeek,
         (SELECT COUNT(*) FROM users WHERE banned_at IS NOT NULL) AS banned,
         (SELECT COUNT(*) FROM games) AS games,
         (SELECT COUNT(*) FROM games WHERE ended_at > ?2) AS gamesToday,
         (SELECT COUNT(*) FROM reports WHERE status = 'new') AS newReports`,
    )
    .bind(now - 7 * DAY, now - DAY)
    .first<{ accounts: number; newThisWeek: number; banned: number; games: number; gamesToday: number; newReports: number }>();
  return row ?? { accounts: 0, newThisWeek: 0, banned: 0, games: 0, gamesToday: 0, newReports: 0 };
}

/** À quoi on joue : les parties terminées des huit dernières semaines, par jeu et par semaine (voir adminPlay.ts) */
export async function playStats(db: D1Database, now = Date.now()): Promise<AdminPlay> {
  const since = playSince(now);
  const { results } = await db
    .prepare(
      `SELECT g.game AS game, CAST((?1 - g.ended_at) / ?2 AS INTEGER) AS week, COUNT(*) AS n,
         AVG(g.ended_at - g.started_at) AS duration, AVG(g.player_count) AS players,
         AVG((SELECT COUNT(*) FROM game_players p WHERE p.game_id = g.id AND p.is_bot = 0)) AS humans
       FROM games g WHERE g.ended_at >= ?3 GROUP BY g.game, week`,
    )
    .bind(now, 7 * DAY, since)
    .all<PlayRow>();
  return summarizePlay(results, since);
}

/** Les dernières parties terminées, de tous les jeux ou d'un seul */
export async function recentGames(db: D1Database, limit = 12, game: GameId | null = null): Promise<AdminGame[]> {
  const { results } = await db
    .prepare(
      `SELECT g.id, g.game, g.variant, g.ended_at, g.rounds,
         (SELECT json_group_array(json_object('name', p.name, 'rank', p.rank, 'bot', p.is_bot))
            FROM game_players p WHERE p.game_id = g.id) AS players
       FROM games g WHERE ?2 IS NULL OR g.game = ?2 ORDER BY g.ended_at DESC LIMIT ?1`,
    )
    .bind(limit, game)
    .all<{ id: string; game: GameId; variant: string; ended_at: number; rounds: number; players: string }>();
  return results.map((r) => ({
    id: r.id,
    game: r.game,
    variant: r.variant,
    endedAt: r.ended_at,
    rounds: r.rounds,
    players: (JSON.parse(r.players) as { name: string; rank: number; bot: number }[])
      .sort((a, b) => a.rank - b.rank)
      .map((p) => ({ name: p.name, rank: p.rank, bot: p.bot === 1 })),
  }));
}

/** Ce que chaque filtre de la liste des joueurs garde, et dans quel ordre ; ?2 est la liste JSON des comptes en ligne */
const FILTER_SQL: Record<UserFilter, { where: string; order: string }> = {
  recent: { where: "1", order: "u.last_seen_at DESC" },
  online: { where: "u.id IN (SELECT value FROM json_each(?2))", order: "u.last_seen_at DESC" },
  new: { where: "u.pseudo IS NOT NULL", order: "u.created_at DESC" },
  reported: {
    where: "u.id IN (SELECT target_id FROM player_reports WHERE status = 'new')",
    order: "(SELECT MAX(created_at) FROM player_reports WHERE target_id = u.id) DESC",
  },
  banned: { where: "u.banned_at IS NOT NULL", order: "u.banned_at DESC" },
  admins: { where: "u.is_admin = 1", order: "u.last_seen_at DESC" },
};

/**
 * La liste des joueurs : un filtre (les derniers venus par défaut), et par-dessus une recherche par pseudo ou email.
 * Sans recherche, les 30 premiers ; avec, les 60 premiers.
 */
export async function findUsers(db: D1Database, query: string, online: Set<string>, filter: UserFilter = "recent"): Promise<AdminUser[]> {
  const q = query.trim().toLowerCase();
  const { where, order } = FILTER_SQL[filter];
  const search = q ? "(u.pseudo LIKE ?1 ESCAPE '\\' OR u.email LIKE ?1 ESCAPE '\\')" : "?1 = ''";
  const term = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : "";
  // ?2 n'est lié que là où la requête s'en sert : SQLite refuse un paramètre de trop
  const statement = db
    .prepare(`${USER_SELECT} WHERE ${where} AND ${search} ORDER BY ${order} LIMIT ${q ? 60 : 30}`)
    .bind(...(filter === "online" ? [term, JSON.stringify([...online])] : [term]));
  try {
    const { results } = await statement.all<AdminUserRow>();
    return results.map((r) => toAdminUser(r, online));
  } catch (err) {
    // « Signalés » avant la migration 0015 : personne
    if (filter === "reported" && err instanceof Error && /no such table/i.test(err.message)) return [];
    throw err;
  }
}

/** Les comptes demandés, dans l'ordre de la liste (ceux qui n'existent plus manquent) */
export async function usersByIds(db: D1Database, ids: string[], online: Set<string>): Promise<AdminUser[]> {
  if (ids.length === 0) return [];
  const { results } = await db
    .prepare(`${USER_SELECT} WHERE u.id IN (SELECT value FROM json_each(?))`)
    .bind(JSON.stringify(ids))
    .all<AdminUserRow>();
  const byId = new Map(results.map((r) => [r.id, toAdminUser(r, online)]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function findUser(db: D1Database, id: string, online: Set<string>): Promise<AdminUser | null> {
  const row = await db.prepare(`${USER_SELECT} WHERE u.id = ?`).bind(id).first<AdminUserRow>();
  return row ? toAdminUser(row, online) : null;
}
